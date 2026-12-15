package router

import (
	"context"
	"fmt"
	"hash/fnv"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/fsnotify/fsnotify"
)

const (
	// reloadDelay groups the events of one change, such as git pull, into one rebuild.
	reloadDelay = 300 * time.Millisecond
	// pollInterval is how often files are compared when file system events are lost, for
	// example on Docker bind mounts under WSL and macOS or on network file systems.
	pollInterval = 10 * time.Second
)

// Watch rebuilds the snapshot after the documentation changes on disk, until the context ends.
// File system events trigger a rebuild 300 ms after the last change; a check every 10 seconds
// catches changes whose events were lost. Hidden files and folders, such as .git, are ignored.
func (rt *Router) Watch(ctx context.Context) {
	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		log.Printf("watch: file system events are unavailable, checking every %s: %v", pollInterval, err)
		watcher = nil
	} else {
		defer watcher.Close()
		rt.watchTree(watcher, rt.root)
	}
	signature := rt.signature()
	ticker := time.NewTicker(pollInterval)
	defer ticker.Stop()
	var delay *time.Timer
	var delayed <-chan time.Time
	var events <-chan fsnotify.Event
	var failures <-chan error
	if watcher != nil {
		events, failures = watcher.Events, watcher.Errors
	}
	for {
		select {
		case <-ctx.Done():
			return
		case event, ok := <-events:
			if !ok {
				events = nil
				continue
			}
			if rt.hidden(event.Name) {
				continue
			}
			if event.Has(fsnotify.Create) {
				if info, err := os.Stat(event.Name); err == nil && info.IsDir() {
					rt.watchTree(watcher, event.Name)
				}
			}
			if delay == nil {
				delay = time.NewTimer(reloadDelay)
			} else {
				delay.Reset(reloadDelay)
			}
			delayed = delay.C
		case err, ok := <-failures:
			if !ok {
				failures = nil
				continue
			}
			log.Printf("watch: %v", err)
		case <-delayed:
			delayed = nil
			rt.Reload()
			signature = rt.signature()
		case <-ticker.C:
			if current := rt.signature(); current != signature {
				signature = current
				rt.Reload()
			}
		}
	}
}

// watchTree adds a folder and all its subfolders to the watcher, skipping hidden folders.
func (rt *Router) watchTree(watcher *fsnotify.Watcher, start string) {
	_ = filepath.WalkDir(start, func(current string, entry fs.DirEntry, err error) error {
		if err != nil || !entry.IsDir() {
			return nil
		}
		if current != rt.root && strings.HasPrefix(entry.Name(), ".") {
			return filepath.SkipDir
		}
		if err := watcher.Add(current); err != nil {
			log.Printf("watch: cannot watch %s, changes there are found by the %s check: %v", rt.withoutRoot(current), pollInterval, err)
		}
		return nil
	})
}

// hidden reports whether a path inside the documentation root has a hidden part.
func (rt *Router) hidden(name string) bool {
	relative, err := filepath.Rel(rt.root, name)
	if err != nil {
		return false
	}
	for _, segment := range strings.Split(filepath.ToSlash(relative), "/") {
		if strings.HasPrefix(segment, ".") && segment != "." && segment != ".." {
			return true
		}
	}
	return false
}

// signature hashes paths, sizes and modification times of all visible documentation files.
func (rt *Router) signature() uint64 {
	hash := fnv.New64a()
	_ = filepath.WalkDir(rt.root, func(current string, entry fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if current != rt.root && strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return nil
		}
		_, _ = fmt.Fprintf(hash, "%s|%d|%d\n", current, info.Size(), info.ModTime().UnixNano())
		return nil
	})
	return hash.Sum64()
}

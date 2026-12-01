// Package history reads the git history of documentation files: the last change of a page,
// the list of its versions, file contents of a past version and the diff between versions.
// It runs the git command line tool, so git and the .git directory of the repository must be
// available next to the documentation.
package history

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Commit is a version of a documentation page.
type Commit struct {
	Hash    string `json:"hash"`
	Short   string `json:"short"`
	Author  string `json:"author"`
	Date    string `json:"date"`
	Subject string `json:"subject"`
}

// Repository gives access to the git history of the documentation root.
type Repository struct {
	docsRoot string
	topLevel string
}

var (
	// ErrUnavailable means that the documentation is not inside a git repository or git is not
	// installed.
	ErrUnavailable  = errors.New("documentation history is unavailable")
	revisionPattern = regexp.MustCompile(`^[0-9a-fA-F]{7,40}$`)
)

const (
	fieldSeparator  = "\x1f"
	recordSeparator = "\x1e"
	commandTimeout  = 15 * time.Second
)

// Open finds the git repository that contains the documentation root. It never fails: when git or
// the repository is missing, every method returns ErrUnavailable.
func Open(docsRoot string) *Repository {
	repository := &Repository{docsRoot: docsRoot}
	output, err := repository.run(context.Background(), docsRoot, "rev-parse", "--show-toplevel")
	if err == nil {
		topLevel, evalErr := filepath.EvalSymlinks(strings.TrimSpace(output))
		if evalErr == nil {
			repository.topLevel = topLevel
		}
	}
	return repository
}

// Available reports whether git history can be read.
func (r *Repository) Available() bool {
	return r.topLevel != ""
}

// ValidRevision reports whether a value looks like a commit hash.
func ValidRevision(revision string) bool {
	return revisionPattern.MatchString(revision)
}

// LastChange returns the latest commit that changed any of the files.
func (r *Repository) LastChange(ctx context.Context, files []string) (*Commit, error) {
	commits, err := r.Log(ctx, files, 1)
	if err != nil || len(commits) == 0 {
		return nil, err
	}
	return &commits[0], nil
}

// Log returns commits that changed any of the files, newest first.
func (r *Repository) Log(ctx context.Context, files []string, limit int) ([]Commit, error) {
	if !r.Available() {
		return nil, ErrUnavailable
	}
	args := []string{"log", fmt.Sprintf("--max-count=%d", limit), "--format=%H" + fieldSeparator + "%h" + fieldSeparator + "%an" + fieldSeparator + "%aI" + fieldSeparator + "%s" + recordSeparator, "--"}
	args = append(args, r.repoPaths(files)...)
	output, err := r.run(ctx, r.topLevel, args...)
	if err != nil {
		return nil, err
	}
	commits := make([]Commit, 0)
	for _, record := range strings.Split(output, recordSeparator) {
		fields := strings.Split(strings.TrimSpace(record), fieldSeparator)
		if len(fields) != 5 {
			continue
		}
		commits = append(commits, Commit{Hash: fields[0], Short: fields[1], Author: fields[2], Date: fields[3], Subject: fields[4]})
	}
	return commits, nil
}

// Commit returns a single commit by hash.
func (r *Repository) Commit(ctx context.Context, revision string) (*Commit, error) {
	if !r.Available() {
		return nil, ErrUnavailable
	}
	if !ValidRevision(revision) {
		return nil, fmt.Errorf("invalid revision")
	}
	output, err := r.run(ctx, r.topLevel, "show", "--no-patch", "--format=%H"+fieldSeparator+"%h"+fieldSeparator+"%an"+fieldSeparator+"%aI"+fieldSeparator+"%s", revision)
	if err != nil {
		return nil, err
	}
	fields := strings.Split(strings.TrimSpace(output), fieldSeparator)
	if len(fields) != 5 {
		return nil, fmt.Errorf("unexpected git output")
	}
	return &Commit{Hash: fields[0], Short: fields[1], Author: fields[2], Date: fields[3], Subject: fields[4]}, nil
}

// Dirty reports whether any of the files has changes that are not committed.
func (r *Repository) Dirty(ctx context.Context, files []string) (bool, error) {
	if !r.Available() {
		return false, ErrUnavailable
	}
	args := append([]string{"status", "--porcelain", "--untracked-files=normal", "--"}, r.repoPaths(files)...)
	output, err := r.run(ctx, r.topLevel, args...)
	if err != nil {
		return false, err
	}
	return strings.TrimSpace(output) != "", nil
}

// Reader returns a function that reads documentation files as they were in a revision.
func (r *Repository) Reader(ctx context.Context, revision string) (func(relative string) ([]byte, error), error) {
	if !r.Available() {
		return nil, ErrUnavailable
	}
	if !ValidRevision(revision) {
		return nil, fmt.Errorf("invalid revision")
	}
	return func(relative string) ([]byte, error) {
		paths := r.repoPaths([]string{relative})
		output, err := r.run(ctx, r.topLevel, "show", revision+":"+paths[0])
		if err != nil {
			return nil, err
		}
		return []byte(output), nil
	}, nil
}

// Diff returns a unified diff of the files between two revisions. An empty "to" compares with
// the current state of the working tree, including uncommitted changes.
func (r *Repository) Diff(ctx context.Context, from, to string, files []string) (string, error) {
	if !r.Available() {
		return "", ErrUnavailable
	}
	if !ValidRevision(from) || (to != "" && !ValidRevision(to)) {
		return "", fmt.Errorf("invalid revision")
	}
	args := []string{"diff", "--no-color", "--no-ext-diff", "--unified=3", from}
	if to != "" {
		args = append(args, to)
	}
	args = append(args, "--")
	args = append(args, r.repoPaths(files)...)
	output, err := r.run(ctx, r.topLevel, args...)
	if err != nil {
		return "", err
	}
	return r.documentationPaths(output), nil
}

// CommitDiff returns the changes that one commit made to the files, as git show does. It also
// works for the first commit of the repository.
func (r *Repository) CommitDiff(ctx context.Context, revision string, files []string) (string, error) {
	if !r.Available() {
		return "", ErrUnavailable
	}
	if !ValidRevision(revision) {
		return "", fmt.Errorf("invalid revision")
	}
	args := []string{"show", "--format=", "--no-color", "--no-ext-diff", "--unified=3", revision, "--"}
	args = append(args, r.repoPaths(files)...)
	output, err := r.run(ctx, r.topLevel, args...)
	if err != nil {
		return "", err
	}
	return r.documentationPaths(output), nil
}

// repoPaths converts paths relative to the documentation root to paths relative to the
// repository root.
func (r *Repository) repoPaths(files []string) []string {
	result := make([]string, 0, len(files))
	for _, file := range files {
		relative, err := filepath.Rel(r.topLevel, filepath.Join(r.docsRoot, filepath.FromSlash(file)))
		if err != nil {
			continue
		}
		result = append(result, filepath.ToSlash(relative))
	}
	return result
}

// documentationPaths rewrites repository paths in diff headers to documentation-root paths.
func (r *Repository) documentationPaths(diff string) string {
	prefix, err := filepath.Rel(r.topLevel, r.docsRoot)
	if err != nil || prefix == "." {
		return diff
	}
	prefix = filepath.ToSlash(prefix) + "/"
	replacer := strings.NewReplacer("a/"+prefix, "a/", "b/"+prefix, "b/")
	lines := strings.Split(diff, "\n")
	for index, line := range lines {
		if strings.HasPrefix(line, "diff --git ") || strings.HasPrefix(line, "--- ") || strings.HasPrefix(line, "+++ ") {
			lines[index] = replacer.Replace(line)
		}
	}
	return strings.Join(lines, "\n")
}

// run executes git. safe.directory is set on the command line, because in a container the
// repository usually belongs to another user than the process.
func (r *Repository) run(ctx context.Context, directory string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, commandTimeout)
	defer cancel()
	command := exec.CommandContext(ctx, "git", append([]string{"-c", "safe.directory=*", "-c", "core.quotepath=off", "-C", directory}, args...)...)
	var stdout, stderr bytes.Buffer
	command.Stdout = &stdout
	command.Stderr = &stderr
	if err := command.Run(); err != nil {
		return "", fmt.Errorf("git %s: %w: %s", args[0], err, strings.TrimSpace(stderr.String()))
	}
	return stdout.String(), nil
}

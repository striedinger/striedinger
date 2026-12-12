interface GitCommandGroup {
  readonly commands: readonly { readonly command: string; readonly description: string }[];
  readonly title: string;
}

export const gitCommandGroups = [
  {
    title: "Set up",
    commands: [
      { command: "git init", description: "Create a new repository in the current folder." },
      { command: "git clone <url>", description: "Copy a remote repository to your machine." },
      {
        command: 'git config --global user.name "Your Name"',
        description: "Set the name recorded in your commits.",
      },
      {
        command: 'git config --global user.email "you@example.com"',
        description: "Set the email recorded in your commits.",
      },
    ],
  },
  {
    title: "Stage and commit",
    commands: [
      { command: "git status", description: "Show changed, staged, and untracked files." },
      { command: "git add <file>", description: "Stage a file's changes for the next commit." },
      { command: "git add -p", description: "Choose which changes to stage, piece by piece." },
      {
        command: 'git commit -m "message"',
        description: "Record the staged changes with a message.",
      },
      { command: "git diff", description: "Show changes that are not staged yet." },
      {
        command: "git diff --staged",
        description: "Show changes that are staged for the next commit.",
      },
      {
        command: "git rm --cached <file>",
        description: "Stop tracking a file but keep it on disk.",
      },
    ],
  },
  {
    title: "Branches",
    commands: [
      { command: "git branch", description: "List local branches." },
      { command: "git switch -c <branch>", description: "Create a branch and switch to it." },
      { command: "git switch <branch>", description: "Switch to an existing branch." },
      { command: "git merge <branch>", description: "Merge another branch into the current one." },
      {
        command: "git rebase <branch>",
        description: "Replay your commits on top of another branch.",
      },
      {
        command: "git cherry-pick <commit>",
        description: "Apply one commit from elsewhere to the current branch.",
      },
      { command: "git branch -d <branch>", description: "Delete a branch that has been merged." },
    ],
  },
  {
    title: "Remotes",
    commands: [
      { command: "git remote -v", description: "List remotes and their URLs." },
      {
        command: "git fetch",
        description: "Download new commits and branches without changing your work.",
      },
      {
        command: "git pull",
        description: "Fetch the remote branch and integrate it into the current one.",
      },
      { command: "git push -u origin <branch>", description: "Publish a branch and track it." },
      {
        command: "git push --force-with-lease",
        description: "Overwrite the remote branch only if nobody else pushed to it.",
      },
      {
        command: "git push origin --delete <branch>",
        description: "Delete a branch on the remote.",
      },
    ],
  },
  {
    title: "History",
    commands: [
      { command: "git log --oneline --graph", description: "Show history as a compact graph." },
      { command: "git show <commit>", description: "Show a commit's message and changes." },
      { command: "git blame <file>", description: "Show who last changed each line of a file." },
      {
        command: "git reflog",
        description: "List every position HEAD has been at, including lost commits.",
      },
      {
        command: "git bisect start",
        description: "Search history for the commit that introduced a bug.",
      },
    ],
  },
  {
    title: "Stash and tags",
    commands: [
      {
        command: "git stash",
        description: "Set aside uncommitted changes and clean the working tree.",
      },
      { command: "git stash pop", description: "Reapply the most recent stash and remove it." },
      { command: "git stash list", description: "List saved stashes." },
      { command: "git tag v1.0.0", description: "Tag the current commit." },
      { command: "git push --tags", description: "Publish all local tags." },
    ],
  },
  {
    title: "Undo",
    commands: [
      { command: "git restore <file>", description: "Discard unstaged changes to a file." },
      {
        command: "git restore --staged <file>",
        description: "Unstage a file but keep its changes.",
      },
      {
        command: "git restore --source <commit> <file>",
        description: "Bring back a file as it was in an earlier commit.",
      },
      {
        command: "git commit --amend --no-edit",
        description: "Add forgotten staged changes to the last commit.",
      },
      { command: "git commit --amend", description: "Rewrite the last commit's message." },
      {
        command: "git reset --soft HEAD~1",
        description: "Undo the last commit and keep its changes staged.",
      },
      {
        command: "git reset --hard HEAD~1",
        description: "Throw away the last commit and its changes.",
      },
      {
        command: "git revert <commit>",
        description: "Create a new commit that undoes an earlier one, safe for shared branches.",
      },
      {
        command: "git reset --hard ORIG_HEAD",
        description: "Undo a merge or rebase that just finished.",
      },
      {
        command: "git reset --hard HEAD@{1}",
        description: "Go back to where HEAD was before the last change, using the reflog.",
      },
      {
        command: "git branch <branch> <commit>",
        description: "Recover a deleted branch from a commit found in the reflog.",
      },
      { command: "git clean -fd", description: "Delete untracked files and folders." },
    ],
  },
] as const satisfies readonly GitCommandGroup[];

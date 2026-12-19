# Pinpoint

Copy or open a GitHub permalink to the lines you have selected in VS Code, pinned to a commit rather than a moving branch.

Pinpoint picks a commit using your local Git history and warns you if the selected lines differ from the committed text.

## Usage

Select some lines (or just put the cursor on one), then either:

- right-click and choose **Copy GitHub Link to Selection** or **Open Selection on GitHub**,
- run the same commands from the Command Palette under the **Pinpoint:** prefix, or
- use the keybindings:

| Command | macOS | Windows / Linux |
| --- | --- | --- |
| Copy GitHub Link to Selection | `⌘ ⇧ ⌥ L` | `Ctrl+Shift+Alt+L` |
| Open Selection on GitHub | `⌘ ⇧ ⌥ O` | `Ctrl+Shift+Alt+O` |

The result is a link like `https://github.com/acme/widgets/blob/3f2a9c1…/src/app.ts#L42-L57`. Copying shows a short confirmation in the status bar. Opening launches your default browser.

## How the commit is chosen

Pinpoint uses local remote-tracking branches to infer what's been pushed. It doesn't contact GitHub to check the link or your access. Those branches can be out of date. Run **Git: Fetch** for the relevant remote to refresh them, then try again.

1. If a remote-tracking branch contains **HEAD**, Pinpoint compares your selected lines with the same lines at HEAD.
2. Otherwise, it looks for the tracked branch on that remote, then the remote's default branch, `main` or `master`. For the first branch it finds, it tries the common ancestor with HEAD, then the branch tip.
3. If the lines match, Pinpoint copies or opens the link without prompting. Unrelated edits don't get in the way.

If there's no match, the choices depend on what Git knows:

| State | Choices |
| --- | --- |
| HEAD is pushed, but the selected lines have uncommitted changes | **Copy Anyway** or **Open Anyway** links to HEAD. |
| HEAD isn't pushed, and the lines differ from the available commits | **Push and Retry**, or **Copy Anyway** or **Open Anyway** to link to the first candidate. |
| No pushed commit was found to link to | **Push and Retry** only. |

**Push and Retry** runs VS Code's Git push command and checks again. It doesn't commit edits. If the lines still differ, you must choose **Copy Anyway** or **Open Anyway** to use the differing version. If there's still no commit to link to, Pinpoint reports an error. Cancelling any prompt stops delivery; it doesn't undo a push you've already requested.

## Which remote

By default Pinpoint uses the remote your current branch tracks, then `origin`, then the first remote that points at GitHub. If the commit is only on one of your remotes (for example on your fork rather than upstream), that remote is used. Set `pinpoint.remote` to force a specific remote.

Remotes on `github.com`, `*.github.com` and `*.ghe.com` are recognised out of the box, including SSH remotes, `ssh.github.com:443` and `github.com-<account>` style SSH aliases. For GitHub Enterprise Server, add the hostname to `pinpoint.githubHosts`.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `pinpoint.remote` | `""` | Name of the remote to link to. Empty picks one automatically as described above. |
| `pinpoint.includeColumns` | `false` | Add column positions (`#L10C5-L12C20`) so GitHub highlights the exact characters instead of whole lines. |
| `pinpoint.githubHosts` | `[]` | Additional hostnames to treat as GitHub, for GitHub Enterprise Server. |

## Installing

Pinpoint is not on the Marketplace yet. For building and testing, use Node.js 22.13 or newer and npm 11. The lockfile uses the public npm registry. From a clean checkout, build a `.vsix` and install it:

```bash
npm ci
npm run package
code --install-extension pinpoint-0.1.0.vsix
```

## Development

```bash
npm ci
npm run compile        # or: npm run watch
npm run test:unit      # pure-Node tests for URL parsing, link building and selection handling
npm run test:integration   # downloads VS Code and runs the extension against a throw-away Git repository
```

Press `F5` in VS Code to launch an Extension Development Host with the extension loaded.

## License

MIT

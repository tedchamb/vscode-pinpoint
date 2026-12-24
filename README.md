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

## Workspace Trust

Pinpoint requires VS Code's built-in Git extension. In **Restricted Mode** that dependency is disabled, so Pinpoint is disabled too. It doesn't read workspace settings, copy links, open a browser or request a push. Only grant trust if you know and trust the workspace's contents.

In a **trusted workspace**, enable the built-in Git extension and the `git.enabled` setting, then open a file in a Git repository. Pinpoint uses your settings, including workspace overrides. Copy and Open act on your command; a push requires choosing **Push and Retry**. If Git is unavailable, check the extension's status and settings, and reload the window after enabling Git.

<details>
<summary>Checking Workspace Trust in a disposable repository</summary>

1. Use an isolated VS Code profile with Workspace Trust enabled and a disposable repository outside any trusted parent. Commit a file locally, add `https://github.com/example/widgets.git` as `origin`, and run `git update-ref refs/remotes/origin/main HEAD` to simulate a pushed branch. Don't fetch or push. Set `pinpoint.includeColumns` to `true` in workspace settings.
2. Open the folder in Restricted Mode. Verify that Git and Pinpoint report being disabled for this workspace and neither Pinpoint command can run.
3. Trust only this disposable folder. Select several characters in the committed file and run Copy. Verify the link includes columns. Edit the selection and try both Copy and Open, cancelling each warning. Verify the clipboard is unchanged and no browser opens.
4. Discard the test edit, remove the simulated branch with `git update-ref -d refs/remotes/origin/main`, reload and run Copy. Verify **Push and Retry** is offered and cancel it. Check that no push took place.
5. Disable `git.enabled` in the test profile and reload. Verify that no link is delivered and Git's disabled state is apparent. Restore the setting and remove the disposable profile and repository.

</details>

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

Pinpoint is not on the Marketplace yet. To install it from VS Code:

1. Download [`pinpoint.vsix`](https://github.com/tedchamb/vscode-pinpoint/releases/latest/download/pinpoint.vsix) from the [latest release](https://github.com/tedchamb/vscode-pinpoint/releases/latest).
2. Run **Extensions: Install from VSIX...** from the Command Palette and choose the file.

Or use a terminal, if the `code` command is set up. In Windows PowerShell, type `curl.exe` instead of `curl`:

```bash
curl -fLO https://github.com/tedchamb/vscode-pinpoint/releases/latest/download/pinpoint.vsix
code --install-extension pinpoint.vsix
```

Pinpoint doesn't update itself when installed this way. To update, delete any `pinpoint.vsix` you downloaded before, install the latest release the same way, then reload VS Code.

To build it yourself instead, run `npm ci` and `npm run package`, then install the `.vsix` it makes. Add `--force` if a newer release is already installed, because a build from a checkout usually has a lower version number.

## Development

Use Node.js 22.13 or newer and npm 11. The lockfile uses the public npm registry.

```bash
npm ci
npm run compile        # or: npm run watch
npm run test:unit      # pure-Node tests for URL parsing, link building and selection handling
npm run test:integration   # downloads VS Code and runs the extension against a throw-away Git repository
npm test               # compile once, then run both suites in order
```

On macOS the integration tests launch VS Code with isolated user data, extensions and Git settings, GPU acceleration off and crash reporting disabled. After the download, the test process has three minutes to finish and exit. A timeout or abnormal exit fails the command even if all test assertions passed.

Press `F5` in VS Code to launch an Extension Development Host with the extension loaded.

## Releases

CI uses Node.js 24. It runs the [release checks](#release-checks) on Linux and macOS, and both test suites on Windows. Pull requests stop there. After everything passes on `main`, CI publishes a [GitHub Release](https://github.com/tedchamb/vscode-pinpoint/releases) if anything that ships has changed since the last one. Changes to only documentation, tests, scripts, workflows or the lockfile don't trigger a release. Any change to `package.json`, `tsconfig.json` or `.vscodeignore` does, including development dependency updates.

CI assigns the next patch version in the build checkout, not by pushing another commit to `main`. It counts the changes merged since the last release, so versions can skip numbers. The release tag and VSIX carry the published version; the checked-in manifest is the development baseline. `pinpoint-<version>.vsix` and `pinpoint.vsix` are the same file, built and checked on Linux.

To start a new minor or major version, set it in a pull request with `npm version 0.2.0 --no-git-tag-version`. Merging it publishes that version, and later patches count from there. Don't create release tags by hand.

If a release doesn't appear, look at the `main` runs on the [Actions page](https://github.com/tedchamb/vscode-pinpoint/actions/workflows/ci.yml?query=branch%3Amain):

- **A test job failed or never got a runner:** re-run the failed jobs, or let the next push to `main` publish the changes.
- **The release job failed:** delete any incomplete draft from the [releases page](https://github.com/tedchamb/vscode-pinpoint/releases), then re-run the failed job. GitHub can refuse to publish an older commit once a later push has changed the workflow files. That later push publishes the changes instead.

CI skips versions already published or superseded and refuses to reuse a tag from a different commit.

### Release checks

From a clean checkout with Git and `unzip` on `PATH`, run `npm run release:check -- 0.1.0`, replacing `0.1.0` with the version in `package.json`. This installs locked dependencies, compiles and runs both test suites, builds the VSIX and checks its contents and identity. The integration tests need a graphical session.

If the package inventory changes intentionally, review the contents before updating the list in `scripts/release-check.cjs`.

## License

MIT

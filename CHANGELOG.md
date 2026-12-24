# Changelog

For changes after 0.1.0, see [GitHub Releases](https://github.com/tedchamb/vscode-pinpoint/releases).

## 0.1.0

- Initial release.
- `Pinpoint: Copy GitHub Link to Selection` and `Pinpoint: Open Selection on GitHub` commands, in the editor context menu, the command palette and on keybindings.
- Links use local remote-tracking branches to identify pushed commits, without a live check of GitHub.
- Warns when the lines differ or no pushed commit is known. Offers `Push and Retry` when HEAD is not known to be pushed.
- Optional column-precise links (`pinpoint.includeColumns`), remote override (`pinpoint.remote`) and GitHub Enterprise hosts (`pinpoint.githubHosts`).

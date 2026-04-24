# Weixin Codex Bridge

Node.js daemon that bridges a single Weixin bot account to a local Codex CLI session.

## Current Status

- Single Weixin bot account
- Per-contact session state
- Default `read_only` mode
- Contact-level execution authorization
- Text replies through local Codex CLI
- Weixin typing support
- Image and file sending from local paths

## Requirements

- Node.js 22+
- A working local `codex` CLI login
- A Weixin bot login that can be completed by QR code

## Environment

Set these environment variables before starting:

```powershell
$env:WORKDIR='D:\path\to\repo'
$env:DATA_DIR='D:\path\to\repo\data-qr-relogin'
$env:WEIXIN_API_BASE='https://ilinkai.weixin.qq.com'
$env:WEIXIN_CDN_BASE='https://novac2c.cdn.weixin.qq.com/c2c'
$env:CODEX_BIN='C:\Users\<you>\AppData\Roaming\npm\codex.cmd'
$env:CODEX_ARGS='exec'
$env:CODEX_TIMEOUT_MS='120000'
$env:CODEX_PROFILE='default'
$env:CODEX_MODEL='gpt-5.4-mini'
$env:CODEX_VERBOSITY='medium'
```

## Start

```powershell
npm install
npm run dev
```

If no saved auth exists under `DATA_DIR`, the daemon will print a QR code for Weixin login.

## Supported Commands

Runner and mode:

- `/runner show`
- `/runner model <name>`
- `/runner profile <name>`
- `/runner timeout <ms>`
- `/runner verbosity low|medium|high`
- `/runner reset`
- `/mode read-only`
- `/mode execute`
- `/auth allow`
- `/auth revoke`

Media:

- `/send image <path>`
- `/send file <path>`

Notes:

- `execute` mode is blocked until that contact sends `/auth allow`.
- `/auth revoke` forces that contact back to `read_only`.
- Media paths may be absolute, relative to `WORKDIR`, or wrapped in `<...>`.

## Verification

```powershell
npm test
npm run typecheck
```

## Repository Notes

- Runtime data is intentionally ignored through `.gitignore`.
- The current feature branch used during development is `task-2-weixin-auth`.
- No GitHub remote is configured yet in this local repository.

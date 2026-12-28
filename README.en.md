# Calvino.top

[简体中文](README.md) · **English** · [Website](https://webos-player.calvino.top/en/) · [Auto-renewal](#automatic-developer-mode-renewal)

An unofficial Quark Drive player for LG webOS TVs with watch history, dual subtitles and video quality controls.

[Download v1.1.1](https://github.com/zcpua/quark-webos-player/releases/download/v1.1.1/com.quarktv.player_1.1.1_all.ipk) · [Release notes](https://github.com/zcpua/quark-webos-player/releases/tag/v1.1.1) · [Full UI preview](preview/TV-UI.pdf)

![Home and recent videos with sample data](preview/home.jpg)

| Playback menu | Dual subtitles |
| --- | --- |
| ![Playback menu](preview/menu.jpg) | ![Dual subtitles](preview/subtitles.jpg) |

Browse and play videos from your own Quark Drive on an LG webOS TV. A single `.ipk` contains the app and its background service. Both run on the TV, so you don't need a separate server.

This independent project has no affiliation with Quark or LG. Use your own account, follow the service terms and play only content you have permission to access. The undocumented Quark TV API may change or stop working at any time.

Developer Mode works without root access. If your TV is already rooted, you can also install the app through Homebrew Channel.

## Features

- Scan a QR code on the TV with the Quark mobile app to sign in.
- Store tokens locally on the TV and refresh expired sessions automatically.
- Browse folders with the directional pad or Magic Remote pointer. Video files are highlighted.
- Resume individual videos from the Recent section on the home screen.
- Seek in the native webOS `<video>` player.
- Automatically match external `.srt`, `.vtt`, `.ass` and `.ssa` files in the same folder, such as `a.mkv` and `a.zh.srt`.
- Read indexed text subtitles from the original MKV even while streaming Quark's MP4 version.
- Mix embedded and external tracks as primary and secondary subtitles. The player remembers your selections for each file.
- Switch between resolutions supplied by Quark without losing your position or either subtitle track.
- Load UTF-8, UTF-16 and GBK subtitles.
- Switch the interface from the default Simplified Chinese to English.
- Relay video range requests through the TV's local service when direct playback fails or requires extra headers.

## Requirements

- An LG webOS TV, preferably running webOS 5.0 or later. The service uses syntax compatible with Node.js 8 and later.
- A computer on the same local network as the TV, with Node.js 16 or later for packaging and installation.
- An LG developer account and the Quark mobile app.

Older webOS 4 TVs ship with an older Node.js runtime and are unsupported.

## Enable Developer Mode

1. Connect the TV to the internet.
2. Find and install **Developer Mode** from the LG Content Store.
3. Open the app and sign in with your LG developer account.
4. Turn on **Dev Mode Status**. The TV will restart.
5. Note the TV's IP address and the passphrase in the lower-left corner of the screen.
6. Before the session expires, keep the TV online and select **EXTEND** in Developer Mode. Apps installed through Developer Mode are removed when the session expires.

See LG's [Developer Mode App guide](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app).

## Install with ares-cli

Install the CLI on your computer.

```bash
npm install -g @webos-tools/cli
```

Run the setup command and choose `add`. Name the device `tv`, enter the TV's IP address and use port `9922` and username `prisoner`.

```bash
ares-setup-device
```

Turn on **Key Server** in Developer Mode on the TV. Run the following command on your computer and enter the passphrase exactly as shown on the TV.

```bash
ares-novacom --device tv --getkey
```

Check the connection.

```bash
ares-device --system-info --device tv
```

To use the prebuilt package, adjust the path to match your download location.

```bash
ares-install --device tv dist/com.quarktv.player_1.1.1_all.ipk
ares-launch --device tv com.quarktv.player
```

To build and install from source, run these commands in the repository root.

```bash
npm install
npm test
npm run package
ares-install --device tv dist/com.quarktv.player_1.1.1_all.ipk
ares-launch --device tv com.quarktv.player
```

Pass both `app` and `service` to `ares-package` if packaging manually. The service ID is `com.quarktv.player.service`.

## Automatic Developer Mode renewal

This optional setup extends your LG Developer Mode session. It has no effect on Quark sign-in or paid subscriptions. Set it up before the session expires. For manual renewal, connect the TV to the internet and select EXTEND in Developer Mode. The automation uses an LG endpoint used by the community. It may change, so check your remaining time periodically.

### 1. Choose a computer that will be awake on schedule

Use your own computer and a paired TV. Install Python 3.9 or later and the webOS CLI. For the first setup, turn on the TV, check that Developer Mode is active and connect both devices to the same network. Replace `tv` with the name you chose when pairing. Test the connection below. If it fails, enable Key Server and repeat the pairing steps in the installation guide.

```sh
ares-device --system-info --device tv
```

### 2. Get the token and test renewal

Review the [renewal script](https://github.com/zcpua/quark-webos-player/blob/main/tools/renew.py) first. It uses the paired `ares-novacom` connection to read `/var/luna/preferences/devmode_enabled` on the TV. It requests renewal from LG and stores the token only after LG reports `result=success`. You never need to copy the token into a website.

On Linux or macOS, run these commands in a terminal.

```sh
mkdir -p "$HOME/.webos-player"
chmod 700 "$HOME/.webos-player"
curl -fsS https://webos-player.calvino.top/renew.py -o "$HOME/.webos-player/renew.py" &&
python3 "$HOME/.webos-player/renew.py" --setup tv
```

On Windows, run these commands in PowerShell.

```powershell
$dir = "$HOME\.webos-player"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Invoke-WebRequest https://webos-player.calvino.top/renew.py -OutFile "$dir\renew.py" -ErrorAction Stop
py -3 "$dir\renew.py" --setup tv
```

Wait for a timestamp and `OK` before scheduling. The token is stored as plain text in `.webos-player/devmode.token` under your home directory. Keep it accessible only to your account. Never upload, screenshot or share it. This example covers one TV. Repeating setup replaces the saved token. Scheduled runs need internet access and the same computer user account. They do not need a live connection to the TV.

### 3A. Linux or macOS with cron

Make sure cron is running. Find your Python executable and open your user’s crontab.

```sh
command -v python3
crontab -e
```

Append the line below, replacing `/usr/bin/python3` with the absolute path printed above. Save and exit. The example runs daily at 09:15 local time. Choose a time when the computer is awake. Omit `--setup` for scheduled runs.

```cron
15 9 * * * /usr/bin/python3 "$HOME/.webos-player/renew.py" >> "$HOME/.webos-player/renew.log" 2>&1
```

Confirm the entry with `crontab -l`. After the first scheduled run, check the latest results below. To stop renewal, remove only the line you added using `crontab -e`.

```sh
tail -n 5 "$HOME/.webos-player/renew.log"
```

### 3B. Windows Task Scheduler

Run these PowerShell commands to get the Python executable path and the script path, in that order.

```powershell
py -3 -c "import sys; print(sys.executable)"
Write-Output "$HOME\.webos-player\renew.py"
```

Open Task Scheduler, choose Create Basic Task and name it “webOS renewal”. Set a daily trigger for 09:15. Choose Start a program. Paste the first path into Program/script and the second into Add arguments, enclosing the second path in double quotes. Use the same account as during setup. You can enable running the task as soon as possible after a missed start.

Right-click the saved task and select Run. Refresh and check Last Run Result. A result of `0x0` indicates success. Disable or delete the task to stop renewal.

### 4. Verify and troubleshoot

Check Remain Session in Developer Mode. The TV may need a full restart to refresh the countdown after remote renewal. If you see ERROR or the time stays unchanged, check connectivity and the task history. Use EXTEND on the TV if expiry is near. After signing in again or changing TVs, repeat the command with `--setup tv` from step 2.

If the session has expired, re-enable Developer Mode, pair again and reinstall the player as needed. When retiring the setup, remove the scheduled task and delete the local `devmode.token` file.

See [LG’s Developer Mode guide](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app) and [webOS Dev Manager’s renewal implementation](https://github.com/webosbrew/dev-manager-desktop/blob/main/src/app/info/renew-script/renew-script.sh.ts).

## Using the player

1. Open **Calvino.top** from the TV's app list.
2. Scan the QR code with the Quark mobile app and confirm sign-in.
3. Use the arrow keys to highlight a folder or video and press OK to open it. You can also click with the Magic Remote.
4. Press Left or Right to skip 10 seconds. Press OK or click an empty part of the video to pause or resume. Controls hide after four seconds of inactivity.
5. Press **Down** for the playback menu. Use Left and Right to choose episodes, quality or subtitles, then press OK. Back closes one level at a time.
6. In the subtitle panel, use Left and Right to switch between primary and secondary subtitles. Select a track with Up or Down and press OK. You can disable either track independently. A positive delay shows subtitles later.
7. In the quality panel, choose a resolution with Up or Down and press OK. Your choice lasts for the current session. Options vary by video and account.
8. The episode list shows videos in the same folder in natural filename order. Autoplay starts the next video from the beginning and stops after the last file. Manually selecting an unfinished video resumes playback.
9. In Settings, choose automatic, direct or local relay playback. For MKV, AVI, WMV, FLV and RMVB, automatic mode first relays Quark's streaming version through the TV and falls back to the original file. For other videos, it tries the original first.

## Sign-in and privacy

After QR authorization, the client uses a third-party service at `api.extscreen.com` for authorization code exchange and token refresh. Quark provides file lists and playback URLs. Only sign in if you understand and trust these services.

The player tries to store tokens and watch history in `/media/internal/quarktv-player/` on the TV. Signing out clears both. Keep your local `data/` directory, QR codes, tokens and signed playback URLs private.

## Homebrew Channel

For rooted TVs with Homebrew Channel installed, the [manifest](homebrew/manifest.json) points to the GitHub release package. Follow the [Homebrew Channel repository instructions](https://github.com/webosbrew/webos-homebrew-channel/issues/133) to include the manifest in a repository index, then add the index on your TV.

## Desktop preview

Run the same interface and background logic in a desktop browser.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:8787/`. This contacts the live Quark TV login service and displays a QR code.

To explore folders and playback with sample data without signing in, use the mock environment.

```bash
npm run dev:mock
```

To check live endpoints without signing in, run the following command.

```bash
npm run test:live
```

## Video formats

- The player recognizes MP4, M4V, MOV, MKV, MK3D, AVI, WebM, ASF, WMV, 3GP, 3GPP, 3G2 and 3GPP2.
- It also recognizes TS, TRP, TP, MTS, M2TS, M2T, MPG, MPEG, MPE, M1V, M2V, VOB and video DAT files.
- It attempts streaming for FLV, F4V, MP4V, RM, RMVB, OGV, OGM, DivX, Xvid, MXF, H264, 264, AVC, H265, 265, HEVC and ISO. Disc mounting and menu navigation are unavailable for ISO files.
- Recognizing a file extension does not guarantee that the TV can decode the original file. Playback depends on the TV model, codec, bitrate, audio track and streams available to your account. See [LG's webOS 26 format table](https://webostv.developer.lge.com/develop/specifications/video-audio-260).

## Known limitations

- 4K MP4 relay playback, resume, quality switching and dual MKV subtitles have been tested on an LG OLED55C5PCA. Results may vary with other models and codecs.
- Quark's current policies and your account determine membership requirements and speed limits.
- MKV files larger than 4 MiB require a usable subtitle index and range reads. If the index is missing, place a matching external subtitle file in the same folder.
- Image-based subtitles such as PGS are unsupported.
- The app does not upload, share or download files for offline viewing.

## Acknowledgments

Thanks to the authors and contributors of [OpenList](https://github.com/OpenListTeam/OpenList) and [NetdiskGo](https://github.com/pengstem/NetdiskGo). Both projects served as references for this player.

## License

[MIT](LICENSE)

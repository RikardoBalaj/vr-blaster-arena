# Meta Quest Browser Launch

This optional workflow is only for opening the app directly in the Meta Quest Browser. For Quest Link from your laptop, use `META_QUEST_LINK_SETUP.md` instead.

## Local headset testing

1. Connect the PC and Meta Quest to the same Wi-Fi network.
2. Start the Quest HTTPS server:

```powershell
npm run dev:quest
```

3. In another terminal, print the headset URL:

```powershell
npm run quest:url
```

4. Open the printed URL in Meta Quest Browser, for example:

```text
https://172.20.10.2:5173
```

5. Accept the local certificate warning if prompted.
6. Press the in-page VR button to enter immersive VR.

## Standalone app behavior

The app includes a web manifest and service worker, so supported browsers can launch it as a fullscreen/standalone PWA. For a native Meta Horizon Store app, package the WebXR/PWA build as an Android app and submit it through Meta's app distribution flow.

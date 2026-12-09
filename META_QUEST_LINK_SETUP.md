# Meta Quest Link Launch

Use this workflow when the Quest is connected to the laptop with Quest Link/Air Link and you want Babylon's built-in VR button to launch the game into the headset.

1. Start Meta Quest Link on the headset.
2. Open the Meta Quest Link/Oculus desktop app on the laptop.
3. Start the local development server:

```powershell
npm run dev
```

4. Open this URL on the laptop, not inside the headset browser:

```text
http://127.0.0.1:5173
```

5. Use a desktop browser with WebXR support, usually Chrome or Edge.
6. Babylon's built-in VR button appears at the bottom right when the browser sees the connected headset.
7. Click that button to enter VR.

If the button does not appear, check that Quest Link is active before loading the page, the headset is awake, and the Meta/Oculus OpenXR runtime is enabled in the desktop app settings.

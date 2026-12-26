// Runs beside an Android emulator and lets the recorder see and touch the phone (android.mjs):
// GET /shot is a picture, /ui says what stands where, /run?c=… is a line for the phone's own shell, and /time sets the
// clock of the status bar, which Android's demo mode keeps still.
import { execFile } from "node:child_process";
import { createServer } from "node:http";

const adb = (...args) =>
  new Promise((resolve, reject) =>
    execFile("adb", args, { encoding: "buffer", maxBuffer: 1e8 }, (e, out, err) => (e ? reject(new Error(String(err))) : resolve(out))),
  );
const ANSWERS = {
  "/shot": () => adb("exec-out", "screencap", "-p"),
  "/ui": async () => (await adb("shell", "uiautomator dump /sdcard/ui.xml"), adb("shell", "cat /sdcard/ui.xml")),
  "/time": () => adb("shell", "am broadcast -a com.android.systemui.demo -e command clock -e hhmm $(date +%I%M)"),
  "/run": (query) => adb("shell", query.get("c")),
};

createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://phone");
  try {
    if (!ANSWERS[pathname]) return res.writeHead(404).end();
    res.end(await ANSWERS[pathname](searchParams));
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
}).listen(7000);

import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

// What a Windows daemon needs in place of POSIX owners and modes. Node reports uid 0 and mode 0666 for everything there
// and its chmod only sets the read-only bit, so a private directory is made with an access list instead.

export const onWindows = process.platform === "win32";

/** Names Windows gives to devices in every directory. Through one of these, a value would not land in a file other programs can open. */
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/** Whether a key cannot be a file's name on this daemon, though it is a valid key elsewhere. */
export function isDeviceName(key: string, windows = onWindows): boolean {
  return windows && DEVICE_NAME.test(key);
}

const run = promisify(execFile);
const COMMAND_TIMEOUT_MS = 5_000;

/** A program of Windows itself, by its full path, so that nothing earlier in PATH runs in its place. */
async function system(program: string, args: readonly string[]): Promise<string> {
  const path = join(process.env.SystemRoot ?? "C:\\Windows", "System32", program);
  const { stdout } = await run(path, [...args], { timeout: COMMAND_TIMEOUT_MS, windowsHide: true });
  return stdout;
}

let account: Promise<string> | undefined;

/** The security id of the account the plugin runs as: unlike its name, it needs no quoting and no domain. */
function accountId(): Promise<string> {
  account ??= system("whoami.exe", ["/user", "/fo", "csv", "/nh"]).then((line) => {
    const id = /"(S-1-[0-9-]+)"\s*$/.exec(line)?.[1];
    if (id === undefined) throw new Error("no security id");
    return id;
  });
  account.catch(() => (account = undefined));
  return account;
}

/** The directories this process made private, by device and inode: a directory that was replaced is done again. */
const done = new Map<string, string>();

/**
 * Makes a directory private to the plugin's account: owned by it, inheriting nothing from above, with one entry that
 * gives that account full control and passes to everything made inside. Windows administrators can still take ownership,
 * as root can read a 0600 file. A link or a junction is refused. Rejects when any step fails, so that a directory that
 * could not be made private is never used.
 */
export async function makePrivate(directory: string): Promise<void> {
  const info = await lstat(directory, { bigint: true });
  if (!info.isDirectory()) throw new Error("not a directory");
  const identity = `${info.dev}:${info.ino}`;
  if (done.get(directory) === identity) return;
  const id = await accountId();
  await system("icacls.exe", [directory, "/setowner", `*${id}`, "/q"]);
  await system("icacls.exe", [directory, "/reset", "/q"]);
  await system("icacls.exe", [directory, "/inheritance:r", "/grant:r", `*${id}:(OI)(CI)F`, "/q"]);
  done.set(directory, identity);
}

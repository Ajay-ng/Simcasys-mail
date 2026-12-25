import net from "node:net";
import { spawn } from "node:child_process";

const startPort = Number(process.argv[2] ?? 3000);

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", () => resolve(false));
    srv.listen(port, () => {
      srv.close(() => resolve(true));
    });
  });
}

async function findFreePort(port) {
  let candidate = port;
  while (candidate < port + 100) {
    if (await isPortFree(candidate)) return candidate;
    candidate += 1;
  }
  throw new Error(`No free port found starting from ${port}`);
}

const freePort = await findFreePort(startPort);
if (freePort !== startPort) {
  console.log(`Port ${startPort} is in use; automatically using port ${freePort}.`);
}

const child = spawn("npx", ["next", "dev", "--turbopack", "-p", String(freePort)], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("exit", (code) => process.exit(code ?? 0));

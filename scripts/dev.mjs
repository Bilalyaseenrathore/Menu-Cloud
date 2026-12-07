import { spawn } from "node:child_process";

const services = [
  { label: "Auth", command: "npm", args: ["run", "dev", "--workspace", "@menucloud/auth"] },
  { label: "Restaurant", command: "npm", args: ["run", "dev", "--workspace", "@menucloud/restaurant"] },
  { label: "Menu", command: "npm", args: ["run", "dev", "--workspace", "@menucloud/menu"] },
  { label: "Frontend", command: "npm", args: ["run", "dev", "--workspace", "@menucloud/frontend"] },
  {
    label: "Nginx API Gateway",
    command: "nginx",
    args: ["-g", "daemon off; pid /tmp/menucloud-nginx-dev.pid; error_log stderr;", "-c", `${process.cwd()}/nginx/nginx.conf`],
  },
];
const children = [];
let stopping = false;

function terminate(child, signal) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
    killer.on("error", () => child.kill(signal));
  } else {
    try { process.kill(-child.pid, signal); } catch (error) {
      if (error.code !== "ESRCH") console.error(`Unable to stop a development service: ${error.message}`);
    }
  }
}

function stopAll(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) terminate(child, signal);
  const forceStop = setTimeout(() => {
    for (const child of children) terminate(child, "SIGKILL");
    process.exit(process.exitCode ?? 0);
  }, 5000);
  forceStop.unref();
}

for (const { label, command, args } of services) {
  console.log(`Starting ${label}`);
  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
    detached: process.platform !== "win32",
    shell: process.platform === "win32",
    windowsHide: true,
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(`${label} failed to start: ${error.message}`);
    process.exitCode = 1;
    stopAll();
  });
  child.on("exit", (code, signal) => {
    if (stopping) return;
    console.error(`${label} stopped unexpectedly (${signal ?? `exit ${code}`}); stopping all services.`);
    process.exitCode = code && code > 0 ? code : 1;
    stopAll();
  });
}

process.on("SIGINT", () => stopAll("SIGINT"));
process.on("SIGTERM", () => stopAll("SIGTERM"));

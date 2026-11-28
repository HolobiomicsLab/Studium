// The launch address comes from the site's public configuration (launchurl): Studium opens it in the person's browser
// only when it is on the site's own origin, under the same scheme rule as the site (https, http for 127.0.0.1 only).
import { describe, expect, it } from "vitest";
import { beginConnect } from "./connect.js";

const SITE = "https://moodle.example.edu/formation";

/** A fetch that answers the public configuration with the given launchurl, and nothing else (no network). */
function configFetch(launchurl: string, wwwroot = SITE): typeof fetch {
  return (async () => new Response(JSON.stringify([{ error: false, data: {
    wwwroot, sitename: "S", enablewebservices: 1, enablemobilewebservice: 1, maintenanceenabled: 0, typeoflogin: 2, launchurl,
  } }]), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
}

describe("beginConnect: the launch address", () => {
  it("accepts a launch address on the site's origin", async () => {
    const start = await beginConnect(SITE, configFetch(`${SITE}/admin/tool/mobile/launch.php`));
    expect(new URL(start.launch).origin).toBe("https://moodle.example.edu");
  });

  it.each([
    ["file:///etc/passwd"],
    ["smb://attacker.example/share/launch.php"],
    ["https://attacker.example/admin/tool/mobile/launch.php"],
    ["https://moodle.example.edu.attacker.example/admin/tool/mobile/launch.php"],
    ["http://moodle.example.edu/admin/tool/mobile/launch.php"],
    ["https://moodle.example.edu:8443/admin/tool/mobile/launch.php"],
    ["javascript:alert(1)"],
    ["not an address"],
  ])("refuses %s with a MoodleError that does not quote it", async (launchurl) => {
    const error = await beginConnect(SITE, configFetch(launchurl)).then(() => null, (e: unknown) => e as { name?: string; code?: string; message?: string });
    expect(error?.name).toBe("MoodleError");
    expect(error?.code).toBe("other_origin");
    expect(error?.message).not.toContain(launchurl);
    expect(error?.message).toContain("https://moodle.example.edu");
  });

  it("refuses http on a real host even when the site address is http on 127.0.0.1", async () => {
    await expect(beginConnect("http://127.0.0.1:8080", configFetch("http://moodle.example.edu/launch.php", "http://127.0.0.1:8080"))).rejects.toMatchObject({ code: "other_origin" });
  });
});

// Every errorcode local_studium's write functions really throw (its lang/en strings and classes/, plugin f325cc8)
// has a code of the publish tools, so no plugin refusal reaches the assistant as a bare moodle_error.
import { describe, expect, it } from "vitest";
import { PLUGIN_ERRORCODES } from "@studium/moodle-client";
import { PLUGIN_TOOL_CODES } from "./moodle-publish-tools.js";

describe("the publish tools' codes for the plugin's errorcodes", () => {
  it("lists the errorcodes the plugin throws from its write functions", () => {
    for (const errorcode of ["writesdisabled", "nopermissions", "sectionnotfound", "invalidinput", "invaliddraft", "alreadypublished", "notstudiumitem", "invalidquestion"]) {
      expect(PLUGIN_ERRORCODES).toContain(errorcode);
    }
  });

  it("maps each to a tool code", () => {
    for (const errorcode of PLUGIN_ERRORCODES.filter((c) => c !== "invalidcode")) {
      expect(PLUGIN_TOOL_CODES[errorcode], errorcode).toMatch(/^[a-z_]+$/);
    }
    expect(PLUGIN_TOOL_CODES["invalidinput"]).toBe("invalid_input");
    expect(PLUGIN_TOOL_CODES["invaliddraft"]).toBe("invalid_draft");
  });
});

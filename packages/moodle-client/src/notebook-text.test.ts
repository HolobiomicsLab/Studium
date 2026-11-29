// Owner's decision of 2026-11-29, « notebook oui »: a Jupyter notebook is read as a source. notebookText turns its JSON
// into plain text: markdown and raw cells as their text, code cells as fenced blocks tagged with the kernel's language,
// in order; every output, attachment and execution count left out. What is not a notebook gives a reason, never throws.
import { expect, it } from "vitest";
import { notebookText } from "./notebook-text.js";

const IMAGE = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** A realistic notebook: markdown with an attachment, code with a stream output and an image output, a raw cell, an empty cell. */
const REALISTIC_NOTEBOOK = JSON.stringify({
  cells: [
    { cell_type: "markdown", metadata: {}, source: ["# Photosynthesis\n", "\n", "Light energy becomes chemical energy in the chloroplast.\n", "![leaf](attachment:leaf.png)"],
      attachments: { "leaf.png": { "image/png": IMAGE } } },
    { cell_type: "code", execution_count: 7, metadata: {}, source: "import numpy as np\nrate = np.linspace(0, 1, 5)\nprint(rate)",
      outputs: [
        { output_type: "stream", name: "stdout", text: ["[0.   0.25 0.5  0.75 1.  ]\n"] },
        { output_type: "execute_result", execution_count: 7, data: { "text/plain": ["OUTPUT-TEXT-RESULT"] }, metadata: {} },
        { output_type: "display_data", data: { "image/png": IMAGE, "text/plain": ["<Figure size 640x480>"] }, metadata: {} },
        { output_type: "error", ename: "ValueError", evalue: "OUTPUT-ERROR", traceback: ["OUTPUT-TRACEBACK"] },
      ] },
    { cell_type: "code", execution_count: null, metadata: {}, source: [], outputs: [] },
    { cell_type: "markdown", metadata: {}, source: "   \n" },
    { cell_type: "raw", metadata: {}, source: ["Raw cell: chlorophyll absorbs red and blue light."] },
  ],
  metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" }, language_info: { name: "python" } },
  nbformat: 4, nbformat_minor: 5,
});

it("keeps markdown, code and raw cells in order, code fenced with the kernel's language", () => {
  const got = notebookText(REALISTIC_NOTEBOOK);
  expect(got).toEqual({ text:
    "# Photosynthesis\n\nLight energy becomes chemical energy in the chloroplast.\n![leaf](attachment:leaf.png)\n\n" +
    "```python\nimport numpy as np\nrate = np.linspace(0, 1, 5)\nprint(rate)\n```\n\n" +
    "Raw cell: chlorophyll absorbs red and blue light.",
  });
});

it("leaves out every output, attachment and execution count", () => {
  const { text } = notebookText(REALISTIC_NOTEBOOK) as { text: string };
  for (const absent of [IMAGE, IMAGE.slice(0, 24), "base64", "[0.   0.25", "OUTPUT-", "Figure size", "ValueError", "image/png", "execution_count", "7"]) {
    expect(text, absent).not.toContain(absent);
  }
});

it("takes the language from language_info when the kernelspec has none, and fences without one otherwise", () => {
  const cell = { cell_type: "code", metadata: {}, source: ["x <- 1"], outputs: [] };
  expect(notebookText(JSON.stringify({ cells: [cell], metadata: { language_info: { name: "R" } }, nbformat: 4, nbformat_minor: 2 })))
    .toEqual({ text: "```R\nx <- 1\n```" });
  expect(notebookText(JSON.stringify({ cells: [cell], metadata: {}, nbformat: 4, nbformat_minor: 2 })))
    .toEqual({ text: "```\nx <- 1\n```" });
  // A language that is not a plain name is not written into the fence.
  expect(notebookText(JSON.stringify({ cells: [cell], metadata: { kernelspec: { language: "py\n```" } }, nbformat: 4, nbformat_minor: 2 })))
    .toEqual({ text: "```\nx <- 1\n```" });
});

it("lengthens the fence when the code holds three backticks", () => {
  const cell = { cell_type: "code", metadata: {}, source: 's = """\n```\n"""', outputs: [] };
  expect(notebookText(JSON.stringify({ cells: [cell], metadata: {}, nbformat: 4, nbformat_minor: 5 })))
    .toEqual({ text: '````\ns = """\n```\n"""\n````' });
});

it("leaves out an image written into a markdown cell as a base64 data address", () => {
  const cell = { cell_type: "markdown", metadata: {}, source: `See ![chart](data:image/png;base64,${IMAGE}) above.` };
  const got = notebookText(JSON.stringify({ cells: [cell], metadata: {}, nbformat: 4, nbformat_minor: 5 })) as { text: string };
  expect(got.text).not.toContain(IMAGE.slice(0, 24));
  expect(got.text).not.toContain("base64");
  expect(got.text).toMatch(/^See .*above\.$/);
});

it("gives empty text for a notebook whose cells are all empty", () => {
  const cells = [{ cell_type: "code", metadata: {}, source: "", outputs: [{ output_type: "stream", name: "stdout", text: "only output" }] }];
  expect(notebookText(JSON.stringify({ cells, metadata: {}, nbformat: 4, nbformat_minor: 5 }))).toEqual({ text: "" });
});

it("gives a reason, never an exception, for what is not a notebook it reads", () => {
  for (const [input, reason] of [
    ["{not json", /not valid JSON/],
    ["[1, 2]", /not a Jupyter notebook/],
    ['{"cells": "nope", "nbformat": 4}', /not a Jupyter notebook/],
    ['{"hello": 1}', /not a Jupyter notebook/],
    ['{"cells": [{"cell_type": "code", "source": 3}], "nbformat": 4}', /not a Jupyter notebook/],
    ['{"worksheets": [{"cells": []}], "nbformat": 3, "metadata": {}}', /nbformat 3.*save it again/],
    ["null", /not a Jupyter notebook/],
  ] as const) {
    const got = notebookText(input);
    expect(got, input).toEqual({ reason: expect.stringMatching(reason) });
  }
});

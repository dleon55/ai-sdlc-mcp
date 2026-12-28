import assert from "node:assert/strict";
import { test } from "node:test";
import { prueba } from "../src/prueba.js";

test("prueba", () => assert.equal(prueba(), 1));

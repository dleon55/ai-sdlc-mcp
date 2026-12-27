import { test } from "node:test";
import assert from "node:assert/strict";
import { suma } from "../src/prueba.js";

test("suma", () => assert.equal(suma(1, 2), 3));

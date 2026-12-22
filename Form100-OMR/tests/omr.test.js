import test from "node:test";
import assert from "node:assert/strict";
import { FORM } from "../src/form100.js";
import {
  computeHomography,
  findCornerMarkers,
  mapPoint,
  readChoice,
  readDigitColumn,
  readForm,
} from "../src/omr.js";

function syntheticImage(width = FORM.width, height = FORM.height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

function fillDisk(image, [centerX, centerY], radius = 6, value = 25) {
  for (let y = Math.floor(centerY - radius); y <= centerY + radius; y += 1) {
    for (let x = Math.floor(centerX - radius); x <= centerX + radius; x += 1) {
      if ((x - centerX) ** 2 + (y - centerY) ** 2 > radius ** 2) continue;
      const offset = (y * image.width + x) * 4;
      image.data[offset] = value;
      image.data[offset + 1] = value;
      image.data[offset + 2] = value;
    }
  }
}

function fillSquare(image, [centerX, centerY], side = 16) {
  const startX = Math.round(centerX - side / 2);
  const startY = Math.round(centerY - side / 2);
  for (let y = startY; y < startY + side; y += 1) {
    for (let x = startX; x < startX + side; x += 1) {
      const offset = (y * image.width + x) * 4;
      image.data[offset] = 0;
      image.data[offset + 1] = 0;
      image.data[offset + 2] = 0;
    }
  }
}

test("the configured layout has exactly 100 questions and 6/3 digit columns", () => {
  assert.equal(FORM.answers.length, 100);
  assert.equal(FORM.answers.every((question) => question.length === 4), true);
  assert.equal(FORM.studentId.length, 6);
  assert.equal(FORM.examCode.length, 3);
});

test("corner detector uses the four outer markers and ignores side markers", () => {
  const image = syntheticImage(500, 760);
  [
    [20, 57],
    [480, 57],
    [480, 744],
    [20, 744],
    [20, 400],
    [480, 400],
  ].forEach((point) => fillSquare(image, point));
  const corners = findCornerMarkers(image);
  const expected = [
    [20, 57],
    [480, 57],
    [480, 744],
    [20, 744],
  ];
  corners.forEach(({ x, y }, index) => {
    assert.ok(Math.abs(x - expected[index][0]) <= 0.5);
    assert.ok(Math.abs(y - expected[index][1]) <= 0.5);
  });
});

test("perspective transform maps each corner and interior points", () => {
  const source = [
    [22, 38],
    [970, 18],
    [1002, 1430],
    [40, 1475],
  ];
  const transform = computeHomography(source, FORM.markers);
  for (let i = 0; i < source.length; i += 1) {
    const actual = mapPoint(transform, source[i]);
    assert.ok(Math.abs(actual[0] - FORM.markers[i][0]) < 1e-6);
    assert.ok(Math.abs(actual[1] - FORM.markers[i][1]) < 1e-6);
  }
});

test("choice reader distinguishes a marked, blank, and multiple answer", () => {
  const image = syntheticImage(300, 100);
  const points = [
    [50, 50],
    [100, 50],
    [150, 50],
    [200, 50],
  ];
  fillDisk(image, points[2]);
  assert.equal(readChoice(image, points).value, "C");
  assert.equal(readChoice(image, points).status, "marked");
  assert.equal(readChoice(syntheticImage(300, 100), points).status, "blank");
  fillDisk(image, points[1]);
  assert.equal(readChoice(image, points).status, "multiple");
});

test("digit reader maps the ten answer rows to numeric digits", () => {
  const image = syntheticImage(200, 200);
  const column = Array.from({ length: 10 }, (_, digit) => [100, 20 + digit * 16]);
  fillDisk(image, column[7]);
  assert.equal(readDigitColumn(image, column).value, "7");
});

test("full form reader returns all answers, the six-digit ID, and three-digit code", () => {
  const image = syntheticImage();
  for (const question of FORM.answers) fillDisk(image, question[0]);
  for (const [index, column] of FORM.studentId.entries()) {
    fillDisk(image, column[Number("123456"[index])]);
  }
  for (const [index, column] of FORM.examCode.entries()) {
    fillDisk(image, column[Number("101"[index])]);
  }

  const result = readForm(image);
  assert.equal(result.studentId, "123456");
  assert.equal(result.examCode, "101");
  assert.equal(result.answers.length, 100);
  assert.equal(result.answers.every((answer) => answer.value === "A"), true);
  assert.deepEqual(result.warnings, []);
});

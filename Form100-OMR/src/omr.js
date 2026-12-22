import { FORM } from "./form100.js";

const ANSWER_LABELS = ["A", "B", "C", "D"];

export function otsuThreshold(imageData) {
  const histogram = new Uint32Array(256);
  const pixels = imageData.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = Math.round(
      pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114,
    );
    histogram[gray] += 1;
  }

  const total = pixels.length / 4;
  let sum = 0;
  for (let value = 0; value < 256; value += 1) {
    sum += value * histogram[value];
  }

  let backgroundWeight = 0;
  let backgroundSum = 0;
  let bestVariance = -1;
  let threshold = 127;
  for (let value = 0; value < 256; value += 1) {
    backgroundWeight += histogram[value];
    if (backgroundWeight === 0) continue;

    const foregroundWeight = total - backgroundWeight;
    if (foregroundWeight === 0) break;

    backgroundSum += value * histogram[value];
    const backgroundMean = backgroundSum / backgroundWeight;
    const foregroundMean = (sum - backgroundSum) / foregroundWeight;
    const variance =
      backgroundWeight *
      foregroundWeight *
      (backgroundMean - foregroundMean) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = value;
    }
  }
  return Math.max(60, Math.min(190, threshold));
}

export function findCornerMarkers(imageData) {
  const { width, height, data } = imageData;
  const count = width * height;
  const threshold = otsuThreshold(imageData);
  const mask = new Uint8Array(count);
  for (let pixel = 0, offset = 0; pixel < count; pixel += 1, offset += 4) {
    const gray = data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114;
    mask[pixel] = gray < threshold ? 1 : 0;
  }

  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  const minSide = width * 0.022;
  const maxSide = width * 0.045;
  const candidates = [];

  for (let start = 0; start < count; start += 1) {
    if (!mask[start] || visited[start]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let area = 0;

    while (head < tail) {
      const pixel = queue[head++];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      area += 1;

      for (let dy = -1; dy <= 1; dy += 1) {
        const nextY = y + dy;
        if (nextY < 0 || nextY >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nextX = x + dx;
          if (nextX < 0 || nextX >= width) continue;
          const next = nextY * width + nextX;
          if (mask[next] && !visited[next]) {
            visited[next] = 1;
            queue[tail++] = next;
          }
        }
      }
    }

    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    const fillRatio = area / (boxWidth * boxHeight);
    const aspectRatio = boxWidth / boxHeight;
    if (
      boxWidth >= minSide &&
      boxWidth <= maxSide &&
      boxHeight >= minSide &&
      boxHeight <= maxSide &&
      aspectRatio >= 0.72 &&
      aspectRatio <= 1.38 &&
      fillRatio >= 0.5
    ) {
      candidates.push({
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
      });
    }
  }

  if (candidates.length < 4) {
    throw new Error("Không tìm thấy đủ bốn dấu góc đen. Hãy chụp trọn phiếu, rõ nét và không bị che.");
  }

  const corners = [
    candidates.reduce((a, b) => (a.x + a.y < b.x + b.y ? a : b)),
    candidates.reduce((a, b) => (a.x - a.y > b.x - b.y ? a : b)),
    candidates.reduce((a, b) => (a.x + a.y > b.x + b.y ? a : b)),
    candidates.reduce((a, b) => (a.x - a.y < b.x - b.y ? a : b)),
  ];
  if (new Set(corners).size !== 4) {
    throw new Error("Không xác định được bốn góc của phiếu. Hãy chụp thẳng hơn và để đủ bốn góc trong ảnh.");
  }

  const area = polygonArea(corners.map(({ x, y }) => [x, y]));
  if (area < width * height * 0.2) {
    throw new Error("Phiếu chiếm quá ít diện tích ảnh. Hãy đưa camera lại gần hơn.");
  }
  return corners;
}

export function computeHomography(sourcePoints, destinationPoints) {
  if (sourcePoints.length !== 4 || destinationPoints.length !== 4) {
    throw new Error("Cần đúng bốn cặp điểm để căn chỉnh phiếu.");
  }
  const matrix = [];
  const values = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = sourcePoints[i];
    const [u, v] = destinationPoints[i];
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }
  const coefficients = solveLinearSystem(matrix, values);
  return [...coefficients, 1];
}

export function mapPoint(homography, [x, y]) {
  const denominator = homography[6] * x + homography[7] * y + 1;
  if (Math.abs(denominator) < 1e-10) {
    throw new Error("Không thể tính phép căn chỉnh của ảnh.");
  }
  return [
    (homography[0] * x + homography[1] * y + homography[2]) / denominator,
    (homography[3] * x + homography[4] * y + homography[5]) / denominator,
  ];
}

export function warpPerspective(imageData, sourceCorners) {
  const homography = computeHomography(
    sourceCorners,
    FORM.markers,
  );
  const inverse = invertHomography(homography);
  const output = new ImageData(FORM.width, FORM.height);
  const source = imageData.data;
  const target = output.data;
  const [a, b, c, d, e, f, g, h] = inverse;

  for (let y = 0; y < FORM.height; y += 1) {
    for (let x = 0; x < FORM.width; x += 1) {
      const denominator = g * x + h * y + 1;
      const sourceX = (a * x + b * y + c) / denominator;
      const sourceY = (d * x + e * y + f) / denominator;
      const targetOffset = (y * FORM.width + x) * 4;
      if (
        sourceX < 0 ||
        sourceY < 0 ||
        sourceX >= imageData.width - 1 ||
        sourceY >= imageData.height - 1
      ) {
        target[targetOffset] = 255;
        target[targetOffset + 1] = 255;
        target[targetOffset + 2] = 255;
        target[targetOffset + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sourceX);
      const y0 = Math.floor(sourceY);
      const dx = sourceX - x0;
      const dy = sourceY - y0;
      const topLeft = (y0 * imageData.width + x0) * 4;
      const topRight = topLeft + 4;
      const bottomLeft = topLeft + imageData.width * 4;
      const bottomRight = bottomLeft + 4;
      const topWeight = 1 - dy;
      const bottomWeight = dy;
      for (let channel = 0; channel < 3; channel += 1) {
        const top =
          source[topLeft + channel] * (1 - dx) +
          source[topRight + channel] * dx;
        const bottom =
          source[bottomLeft + channel] * (1 - dx) +
          source[bottomRight + channel] * dx;
        target[targetOffset + channel] = Math.round(
          top * topWeight + bottom * bottomWeight,
        );
      }
      target[targetOffset + 3] = 255;
    }
  }
  return output;
}

export function readMark(imageData, [centerX, centerY], options = {}) {
  const radius = options.radius ?? 7;
  const threshold = options.threshold ?? 132;
  const pixels = imageData.data;
  let sampled = 0;
  let dark = 0;
  for (let y = Math.floor(centerY - radius); y <= centerY + radius; y += 1) {
    for (let x = Math.floor(centerX - radius); x <= centerX + radius; x += 1) {
      if ((x - centerX) ** 2 + (y - centerY) ** 2 > radius ** 2) continue;
      if (x < 0 || y < 0 || x >= imageData.width || y >= imageData.height) continue;
      const offset = (y * imageData.width + x) * 4;
      const gray =
        pixels[offset] * 0.299 +
        pixels[offset + 1] * 0.587 +
        pixels[offset + 2] * 0.114;
      sampled += 1;
      if (gray < threshold) dark += 1;
    }
  }
  return sampled ? dark / sampled : 0;
}

export function readChoice(imageData, coordinates, options = {}) {
  const minFill = options.minFill ?? 0.18;
  const fills = coordinates.map((point) => readMark(imageData, point, options));
  const ranked = fills
    .map((fill, index) => ({ fill, index }))
    .sort((a, b) => b.fill - a.fill);
  if (ranked[0].fill < minFill) {
    return { value: "", status: "blank", fills };
  }
  if (ranked[1].fill >= minFill && ranked[1].fill >= ranked[0].fill * 0.65) {
    return { value: "", status: "multiple", fills };
  }
  return { value: ANSWER_LABELS[ranked[0].index], status: "marked", fills };
}

export function readDigitColumn(imageData, coordinates, options = {}) {
  const minFill = options.minFill ?? 0.18;
  const fills = coordinates.map((point) => readMark(imageData, point, options));
  const ranked = fills
    .map((fill, index) => ({ fill, index }))
    .sort((a, b) => b.fill - a.fill);
  if (ranked[0].fill < minFill) {
    return { value: "", status: "blank", fills };
  }
  if (ranked[1].fill >= minFill && ranked[1].fill >= ranked[0].fill * 0.65) {
    return { value: "", status: "multiple", fills };
  }
  return { value: String(ranked[0].index), status: "marked", fills };
}

export function readForm(imageData, options = {}) {
  const answers = FORM.answers.map((coordinates) =>
    readChoice(imageData, coordinates, options),
  );
  const studentDigits = FORM.studentId.map((coordinates) =>
    readDigitColumn(imageData, coordinates, options),
  );
  const codeDigits = FORM.examCode.map((coordinates) =>
    readDigitColumn(imageData, coordinates, options),
  );
  return {
    answers,
    studentId: joinDigits(studentDigits),
    examCode: joinDigits(codeDigits),
    warnings: [
      ...answers.flatMap((answer, index) =>
        answer.status === "multiple" ? [`Câu ${index + 1}: tô nhiều đáp án`] : [],
      ),
      studentDigits.some((digit) => digit.status !== "marked")
        ? "Không đọc đủ 6 chữ số báo danh"
        : "",
      codeDigits.some((digit) => digit.status !== "marked")
        ? "Không đọc đủ 3 chữ số mã đề"
        : "",
    ].filter(Boolean),
  };
}

function joinDigits(digits) {
  return digits
    .map((digit) => (digit.status === "marked" ? digit.value : "?"))
    .join("");
}

function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

function solveLinearSystem(matrix, values) {
  const size = values.length;
  const augmented = matrix.map((row, i) => [...row, values[i]]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) {
        pivot = row;
      }
    }
    if (Math.abs(augmented[pivot][column]) < 1e-12) {
      throw new Error("Bốn dấu góc bị trùng hoặc gần nằm trên một đường thẳng.");
    }
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const divisor = augmented[column][column];
    for (let i = column; i <= size; i += 1) augmented[column][i] /= divisor;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let i = column; i <= size; i += 1) {
        augmented[row][i] -= factor * augmented[column][i];
      }
    }
  }
  return augmented.map((row) => row[size]);
}

function invertHomography(h) {
  const [a, b, c, d, e, f, g, i, j] = h;
  const determinant =
    a * (e * j - f * i) -
    b * (d * j - f * g) +
    c * (d * i - e * g);
  if (Math.abs(determinant) < 1e-12) {
    throw new Error("Phép căn chỉnh ảnh không khả nghịch.");
  }
  const inverse = [
    e * j - f * i,
    c * i - b * j,
    b * f - c * e,
    f * g - d * j,
    a * j - c * g,
    c * d - a * f,
    d * i - e * g,
    b * g - a * i,
    a * e - b * d,
  ].map((value) => value / determinant);
  const scale = inverse[8];
  return inverse.map((value) => value / scale);
}

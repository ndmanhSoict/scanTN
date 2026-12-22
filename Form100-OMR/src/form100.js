export const FORM = Object.freeze({
  width: 1057,
  height: 1600,
  markers: [
    [39, 119],
    [1017, 119],
    [1017, 1564],
    [39, 1564],
  ],
  answers: createAnswerCoordinates(),
  studentId: createColumnCoordinates([149.9, 181.3, 212.2, 243.3, 274.1, 305.9]),
  examCode: createColumnCoordinates([373.1, 404, 435.1]),
});

function createColumnCoordinates(columns) {
  const rows = [362.3, 396.5, 433.1, 468.5, 505.8, 541.6, 578.1, 613.5, 650.8, 686.1];
  return columns.map((x) => rows.map((y) => [x, y]));
}

function createAnswerCoordinates() {
  const topRows = [362.3, 396.5, 433.1, 468.5, 505.8, 541.6, 578.1, 613.5, 650.8, 686.1];
  const middleRows = [759.1, 793.7, 830.4, 865.9, 903.2, 939, 975.5, 1011, 1048.3, 1083.5];
  const bottomRows = [1154.3, 1188.9, 1225.6, 1261.1, 1298.4, 1334.2, 1370.7, 1406.2, 1443.5, 1478.7];
  const columnGroups = [
    [560.3, 591.1, 622.3, 653.1],
    [750, 780.9, 812, 842.9],
    [181.3, 212.2, 243.3, 274.1],
    [373.1, 404, 435.1, 466.1],
    [560.3, 591.1, 622.3, 653.1],
    [750, 780.9, 812, 842.9],
    [181.3, 212.2, 243.3, 274.1],
    [373.1, 404, 435.1, 466.1],
    [560.3, 591.1, 622.3, 653.1],
    [750, 780.9, 812, 842.9],
  ];
  const rowGroups = [
    topRows,
    topRows,
    middleRows,
    middleRows,
    middleRows,
    middleRows,
    bottomRows,
    bottomRows,
    bottomRows,
    bottomRows,
  ];

  return columnGroups.flatMap((xs, groupIndex) =>
    rowGroups[groupIndex].map((y) => xs.map((x) => [x, y])),
  );
}

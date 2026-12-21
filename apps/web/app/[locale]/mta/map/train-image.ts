const trainImagePrefix = "train-";
const compactSuffix = "-compact";
const pixelRatio = 5;
const imageWidth = 18;
const imagePadding = 2;
const carWidth = imageWidth - imagePadding * 2;
const couplerGap = 2;
const fullTrain = { carCount: 5, carLength: 36 };
const compactTrain = { carCount: 3, carLength: 22 };

export function getTrainImageId(color: string): string {
  return `${trainImagePrefix}${color.replace("#", "")}`;
}

export function createTrainImage(
  imageId: string,
): { readonly data: ImageData; readonly pixelRatio: number } | null {
  if (!imageId.startsWith(trainImagePrefix)) return null;
  const isCompact = imageId.endsWith(compactSuffix);
  const colorHex = imageId.slice(
    trainImagePrefix.length,
    isCompact ? -compactSuffix.length : undefined,
  );
  if (!/^[\da-f]{6}$/iu.test(colorHex)) return null;
  const color = `#${colorHex}`;
  const { carCount, carLength } = isCompact ? compactTrain : fullTrain;
  const imageHeight = carCount * carLength + (carCount - 1) * couplerGap + imagePadding * 2;

  const canvas = document.createElement("canvas");
  canvas.width = imageWidth * pixelRatio;
  canvas.height = imageHeight * pixelRatio;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.scale(pixelRatio, pixelRatio);

  const left = imagePadding;
  const centerX = imageWidth / 2;
  const carTops = Array.from(
    { length: carCount },
    (_, carIndex) => imagePadding + carIndex * (carLength + couplerGap),
  );
  const lastCarIndex = carCount - 1;

  context.fillStyle = "rgb(32 33 36 / 0.9)";
  for (const carTop of carTops.slice(1)) {
    context.fillRect(centerX - 1.5, carTop - couplerGap - 1, 3, couplerGap + 2);
  }

  context.shadowColor = "rgb(0 0 0 / 0.35)";
  context.shadowBlur = 2.5;
  for (const [carIndex, carTop] of carTops.entries()) {
    context.beginPath();
    context.roundRect(
      left - 1,
      carTop - 1,
      carWidth + 2,
      carLength + 2,
      carIndex === 0 ? [5, 5, 3, 3] : 3,
    );
    context.fillStyle = "rgb(32 33 36 / 0.9)";
    context.fill();
  }
  context.shadowColor = "transparent";

  for (const [carIndex, carTop] of carTops.entries()) {
    context.beginPath();
    context.roundRect(left, carTop, carWidth, carLength, carIndex === 0 ? [4, 4, 2, 2] : 2);
    context.fillStyle = color;
    context.fill();

    context.fillStyle = "rgb(255 255 255 / 0.28)";
    context.fillRect(left + 1, carTop + 1.5, 1, carLength - 3);
    context.fillStyle = "rgb(0 0 0 / 0.18)";
    context.fillRect(left + carWidth - 2, carTop + 1.5, 1, carLength - 3);

    context.beginPath();
    context.roundRect(left + 3, carTop + 2.5, carWidth - 6, carLength - 5, 1.5);
    context.fillStyle = "rgb(0 0 0 / 0.12)";
    context.fill();

    const unitHeight = Math.min(5, carLength / 6);
    for (const unitCenter of [0.3, 0.7]) {
      context.beginPath();
      context.roundRect(
        left + 3.5,
        carTop + carLength * unitCenter - unitHeight / 2,
        carWidth - 7,
        unitHeight,
        1,
      );
      context.fillStyle = "rgb(255 255 255 / 0.6)";
      context.fill();
      context.fillStyle = "rgb(0 0 0 / 0.2)";
      context.fillRect(
        centerX - 0.25,
        carTop + carLength * unitCenter - unitHeight / 2 + 1,
        0.5,
        unitHeight - 2,
      );
    }

    if (carIndex === 0) {
      context.beginPath();
      context.roundRect(left + 1.5, carTop + 1.2, carWidth - 3, 3.2, [2.5, 2.5, 0.8, 0.8]);
      context.fillStyle = "rgb(22 30 44 / 0.92)";
      context.fill();
      context.beginPath();
      context.arc(left + 2, carTop + 0.9, 1.1, 0, Math.PI * 2);
      context.arc(left + carWidth - 2, carTop + 0.9, 1.1, 0, Math.PI * 2);
      context.fillStyle = "#fff6c2";
      context.fill();
    }

    if (carIndex === lastCarIndex) {
      context.beginPath();
      context.arc(left + 2, carTop + carLength - 0.9, 0.9, 0, Math.PI * 2);
      context.arc(left + carWidth - 2, carTop + carLength - 0.9, 0.9, 0, Math.PI * 2);
      context.fillStyle = "#ff3b30";
      context.fill();
    }
  }

  return {
    data: context.getImageData(0, 0, canvas.width, canvas.height),
    pixelRatio,
  };
}

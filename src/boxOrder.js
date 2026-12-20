export function sortBoxes(boxes) {
  return [...boxes].sort((a, b) => {
    const aPosition = Number.isInteger(a.position) ? a.position : null;
    const bPosition = Number.isInteger(b.position) ? b.position : null;

    if (aPosition !== null && bPosition !== null && aPosition !== bPosition) {
      return aPosition - bPosition;
    }
    if (aPosition !== null && bPosition === null) return -1;
    if (aPosition === null && bPosition !== null) return 1;

    return (
      String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")) ||
      String(a.id).localeCompare(String(b.id))
    );
  });
}

export function moveBox(boxes, boxId, targetIndex) {
  const currentIndex = boxes.findIndex((box) => String(box.id) === String(boxId));

  if (
    currentIndex < 0 ||
    currentIndex === targetIndex ||
    !Number.isInteger(targetIndex) ||
    targetIndex < 0 ||
    targetIndex >= boxes.length
  ) {
    return null;
  }

  const reordered = [...boxes];
  const [movedBox] = reordered.splice(currentIndex, 1);
  reordered.splice(targetIndex, 0, movedBox);
  return reordered;
}

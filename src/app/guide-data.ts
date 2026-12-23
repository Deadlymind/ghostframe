export const guide = {
  kind: "Photo alignment",
  input: "PNG, JPG, WebP",
  output: "HTML, PNG, WebM / MP4",
  steps: [
    "Choose the reference image first, then add a second photo.",
    "Fade between images to line up the same landmark. Adjust position and scale.",
    "Share an interactive comparison or record a time-lapse.",
  ],
  question: "Do I need camera access?",
  answer:
    "No. You can work entirely from saved photos. Camera access is only needed for a new capture.",
} as const;

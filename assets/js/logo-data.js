// The F.W.D. logo, traced from the original artwork (fwd-logo.png) into straight-edged shapes.
// Units: logo pixels, origin top-left, y down. Mark = 716 × 263. With the tagline the logo is 716 × 380.
// Plain script (not a module) so it also works when index.html is opened straight from the folder.
globalThis.FWD_LOGO = {
  width: 716,
  height: 263,
  colors: { background: '#222120', mark: '#F6F4F1' },
  shapes: [
    { name: 'F', outer: [[0, 18.5], [203.5, 18.5], [203.5, 75], [61, 75], [61, 114], [177.5, 114], [177.5, 169], [61, 169], [61, 250.5], [0, 250.5]] },
    { name: 'W', outer: [[182.5, 168.5], [225, 126], [304.25, 205.25], [334.5, 175], [287, 127.5], [323, 91.5], [370.5, 139], [401, 108.5], [333.25, 40.75], [373.75, 0.25], [456.5, 83], [456.5, 130], [324, 262.5], [276.5, 262.5]] },
    { name: 'D', outer: [[464, 18.5], [598, 18.5], [714, 134.5], [598, 250.5], [464, 250.5]], holes: [[[522, 77], [563.5, 77], [623, 134.5], [563.5, 192], [522, 192]]] },
  ],
  // Words printed on the shapes, in the background colour.
  words: [
    { text: 'Functional', x: 31, y: 56, size: 29, length: 148 },
    { text: 'Design', x: 488, y: 55, size: 30, length: 94 },
    { text: 'Works', cx: 375, cy: 172, rotate: -45, size: 29, length: 104 },
  ],
  tagline: { text: 'keep moving FWD', x: 15, y: 360, size: 70, length: 649 },
};

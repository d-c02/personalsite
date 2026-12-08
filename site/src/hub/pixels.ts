/** One pixel density for every sprite and texture, so pixels match in size on screen. */
export const TEXELS_PER_UNIT = 32;

/** The DB32 palette every piece of art is drawn in. */
export const DB32 = (
  "000000 222034 45283c 663931 8f563b df7126 d9a066 eec39a fbf236 99e550 6abe30 37946e 4b692f 524b24 323c39 3f3f74 " +
  "306082 5b6ee1 639bff 5fcde4 cbdbfc ffffff 9badb7 847e87 696a6a 595652 76428a ac3232 d95763 d77bba 8f974a 8a6f30"
)
  .split(" ")
  .map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));

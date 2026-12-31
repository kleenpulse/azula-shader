/** What can lie on a surface besides paint, and what has a say in that only as long as there is some of it. */
export const FINE = {
  clearcoat: "clearcoatMap clearcoatRoughnessMap clearcoatNormalMap clearcoatNormalScale",
  sheen: "sheenColor sheenColorMap sheenRoughness sheenRoughnessMap",
  iridescence: "iridescenceMap iridescenceThicknessMap iridescenceIOR iridescenceThicknessMinimum iridescenceThicknessMaximum",
  anisotropy: "anisotropyMap anisotropyRotation",
  diffuseRoughness: "diffuseRoughnessMap",
  transmission: "transmissionMap thicknessMap thickness attenuationDistance attenuationColor dispersion",
} as const;

/**
 * Built-in Montgomery County summaries, so every mode of the workbench can be
 * tried without uploading a file. Each is a PermitClear summary of the named
 * county guidance and says so in its first line; none reproduces an official
 * document.
 */

export type SampleDocId = "zta-26-06" | "dhca-class3" | "scanned-variance";

export interface SampleDoc {
  id: SampleDocId;
  shortLabel: string;
  title: string;
  issuer: string;
  pageCount: number;
  text: string;
}

const ZTA_26_06_TEXT = `PERMITCLEAR SUMMARY (not an official document)
Montgomery County ADU zoning and permits after Ordinance 20-36 (ZTA 26-06), effective October 5, 2026
Summarized from the DPS Guidelines for Accessory Dwelling Units (revised Oct 2026) DHCA's application steps and the DPS Development Standards sheets for each zone. Read the originals before relying on any line.

1. SIZE AND NUMBER
1.1 An ADU may not be greater than 75 percent of the size of the principal single-family detached dwelling. The former 1,200 sq ft cap no longer applies.
1.2 Only one ADU is permitted per lot. An ADU may not be on a lot where a short-term residential rental exists or is licensed.

2. SETBACKS, HEIGHT AND COVERAGE
2.1 An ADU must comply with the setback, height and building lot coverage standards applicable to an accessory structure in the underlying zone.
2.2 Accessory structures are allowed in the rear yard only. Minimum side and rear setbacks: 5 ft (R-60, R-90); 12 ft side and 7 ft rear (R-200); 15 ft side and 10 ft rear (RE-1, RE-2).
2.3 In R-60 and R-90, the side and rear setback increases 2 ft for each foot of height over 15 ft, and 2 ft for every 2 ft that a wall along a side or rear lot line exceeds 24 ft.
2.4 Maximum accessory structure height: 20 ft (R-60, R-90), 35 ft (R-200), 50 ft (RE-1, RE-2), measured to the highest point of the roof.
2.5 The footprint cap for accessory buildings (50 percent of the main building's footprint or 600 sq ft) does not apply to a detached ADU.
2.6 Lot coverage, including accessory buildings: 35% (R-60), 30% (R-90), 25% (R-200), 15% (RE-1), 25% (RE-2).
2.7 Certain detached structures legally built before May 31, 2012 may qualify for an exception from setback and floor-area requirements if not increased in size or height and no new windows are installed on a wall nearest an abutting property.

3. PARKING
3.1 Within one mile of a Metrorail, Purple Line or MARC Rail station, no additional parking space is required. Elsewhere, one on-site space is required for the ADU in addition to the spaces the house must have; if the house has none, only the ADU space is needed. A Hearing Examiner may grant a waiver.

4. FIRE PROTECTION
4.1 A detached ADU must have an NFPA 13D sprinkler system. An attached ADU needs one only if the existing house is sprinklered. Check with WSSC on pipe and meter size.

5. ORDER OF APPROVALS
5.1 Before applying for a building permit, apply for an ADU license with DHCA. DHCA provides stamped drawings and an ADU Preliminary Inspection Report, which must be submitted with the DPS application.
5.2 Depending on scope, electrical, fire protection, mechanical, right-of-way and drainage permits are also issued by DPS. Water and gas permits come from WSSC. A sediment control permit is needed at 5,000 sq ft of disturbance or 100 cubic yards of earth movement.
5.3 After the final DPS inspection, DHCA inspects the ADU and issues the license.

6. MUNICIPALITIES
6.1 Rockville and Gaithersburg administer their own zoning and permits. In Takoma Park, county zoning and DPS permits apply; the city issues the rental license.`;

const DHCA_CLASS3_TEXT = `PERMITCLEAR SUMMARY (not an official document)
DHCA Class 3 Accessory Dwelling Unit license: steps and requirements
Summarized from DHCA's Class 3 ADU information sheet and ADU requirements sheet (rev. 09/04/2025). Read the originals before relying on any line.

APPLICATION
- Submit the application, proof of residency and a signed affidavit for every owner, a drawing of the ADU and a drawing of the driveway or parking area (8.5 x 11 in).
- Fee $615: $260 filing, $230 public notice sign, $125 annual license. Takoma Park properties pay $490; the city issues the rental license.
- DHCA reviews for completeness within 5 business days.
- Either the house or the ADU must be the owner's primary residence. Bill 41-26, enacted over a veto on December 1, 2026, removes this requirement once it takes effect.

NOTICE AND INSPECTION
- Post the public notice sign within 5 days of acceptance. Keep it up at least 30 days and until the initial inspection is completed.
- Housing Code Enforcement inspects. The Director issues a preliminary report after the initial inspection, and a final report after the final inspection.
- Construction may not start before the DHCA preliminary inspection report. Open permits must be finalized before the license is issued.

LICENSE
- The license is approved 30 days after the Director's report.
- Houses built before 1978 need MDE registration and a passed lead paint inspection first.
- No more than two adults may live in the ADU. A basement ADU needs a 6 ft 8 in finished ceiling.`;

/** A flat image scan: the text layer holds only a few stray characters. */
const SCANNED_VARIANCE_TEXT = `BOA     .  0F APP .ALS
  ~  .   .   [scan]   p.1`;

export const SAMPLE_DOCS: readonly SampleDoc[] = [
  {
    id: "zta-26-06",
    shortLabel: "ADU zoning summary",
    title: "PermitClear summary: MoCo ADU zoning and permits after ZTA 26-06",
    issuer: "PermitClear summary of DPS guidance",
    pageCount: 2,
    text: ZTA_26_06_TEXT,
  },
  {
    id: "dhca-class3",
    shortLabel: "DHCA license summary",
    title: "PermitClear summary: DHCA Class 3 ADU license steps",
    issuer: "PermitClear summary of DHCA guidance",
    pageCount: 1,
    text: DHCA_CLASS3_TEXT,
  },
  {
    id: "scanned-variance",
    shortLabel: "Scanned filing (demo)",
    title: "Demo: a scanned PDF with no text layer",
    issuer: "PermitClear demo file (not a real case)",
    pageCount: 14,
    text: SCANNED_VARIANCE_TEXT,
  },
];

export function getSampleDoc(id: string): SampleDoc | undefined {
  return SAMPLE_DOCS.find((doc) => doc.id === id);
}

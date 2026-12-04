/**
 * Built-in Montgomery County rulebook excerpts, so every mode of the workbench
 * can be tried without uploading a file. These are condensed, illustrative
 * excerpts written for PermitClear, not reproductions of official documents.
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

const ZTA_26_06_TEXT = `MONTGOMERY COUNTY DEPARTMENT OF PERMITTING SERVICES
Accessory Dwelling Unit Guidelines, Effective October 5, 2026
Implementing Ordinance 20-36 (Zoning Text Amendment 26-06), enacted September 15, 2026

1. PURPOSE
These guidelines explain how DPS reviews building permit applications for attached and detached accessory dwelling units (ADUs) under Section 59.3.3.3.A of the Zoning Ordinance as amended by Ordinance 20-36. They replace the October 2019 guidelines issued under ZTA 19-01.

2. FLOOR AREA
2.1 The gross floor area of an ADU must not exceed 75 percent of the gross floor area of the principal dwelling. The former absolute limit of 1,200 square feet no longer applies.
2.2 Cellar space and attic space with less than 7 feet of clear height are excluded from both figures. Applicants must submit a floor area worksheet signed by the designer of record.

3. LOT AND SITE STANDARDS
3.1 A detached ADU is permitted on any lot that meets the minimum lot area of its zone: 4,000 sq ft (R-40), 6,000 sq ft (R-60), 9,000 sq ft (R-90), 20,000 sq ft (R-200), 40,000 sq ft (RE-1) and 87,120 sq ft (RE-2 and RE-2C).
3.2 Total lot coverage, including the ADU, must not exceed 35 percent (R-40 and R-60), 30 percent (R-90), 25 percent (R-200), 15 percent (RE-1) or 10 percent (RE-2 and RE-2C).
3.3 Detached accessory structure setbacks, including detached ADUs: side 5 ft and rear 5 ft (R-40, R-60 and R-90); side 12 ft and rear 7 ft (R-200); side 17 ft and rear 35 ft (RE-1, RE-2 and RE-2C). Maximum height is 20 ft, or 25 ft in the RE zones. The ADU must sit behind the front building line of the principal dwelling.
3.4 An existing accessory structure that does not meet 3.3 may not be converted to habitable space unless the Board of Appeals grants a variance.

4. FIRE PROTECTION
4.1 Every detached ADU and every conversion of a garage or other accessory structure to an ADU must be protected by an automatic sprinkler system designed to NFPA 13D. Sprinkler shop drawings are reviewed by the DPS Fire Protection section before the building permit is released.
4.2 The applicant should confirm with WSSC whether the domestic water meter must be upsized to supply the sprinkler demand. A meter change requires a separate WSSC permit.

5. SEQUENCE OF APPROVALS
5.1 DPS will not accept a building permit application for an ADU until the applicant provides (a) the DHCA Class 3 Accessory Dwelling Unit license approval and (b) the affidavit confirming the DHCA notice sign was posted for 30 consecutive days.
5.2 Applications submitted without these items are returned without review. The 30-day posting period restarts if the sign is removed or becomes illegible.

6. PARKING
6.1 One on-site parking space is required for the ADU in addition to the spaces required for the principal dwelling, except where the lot is within one-half mile of a Metrorail station or a Purple Line station.
6.2 Where a garage is converted, the parking space lost must be replaced on site unless the lot qualifies under 6.1.

7. UTILITIES
7.1 A detached ADU may share the water and sewer service of the principal dwelling only where WSSC confirms capacity. WSSC may assess a System Development Charge.
7.2 In the RE-1, RE-2 and RE-2C zones, most lots are served by a private well and septic system. The DPS Well and Septic Section must confirm that the drainfield and its reserve area can carry the added unit before the building permit is approved.

8. MUNICIPALITIES
8.1 These guidelines do not apply in the City of Rockville or the City of Gaithersburg, which administer their own zoning and building permits. In the City of Takoma Park, county zoning and DPS permits apply, but rental licensing and tree permits are issued by the City.`;

const DHCA_CLASS3_TEXT = `MONTGOMERY COUNTY DEPARTMENT OF HOUSING AND COMMUNITY AFFAIRS
Office of Landlord-Tenant Affairs
Class 3 Accessory Dwelling Unit Rental License: Applicant Checklist (Chapter 29)

BEFORE YOU APPLY
[ ] Owner occupancy is no longer required. Bill 41-26 removed it when the County Council overrode the veto 10-0 on December 1, 2026.
[ ] You will hold no more than 2 ADU licenses in the county, including this one.
[ ] The property is in a zone that allows an ADU and is not within the City of Rockville, the City of Gaithersburg or the City of Takoma Park.
[ ] You have not yet applied to DPS for the building permit. DPS requires this license approval first.

APPLICATION PACKAGE
[ ] Completed Class 3 Accessory Dwelling Unit License Application, signed by all owners of record.
[ ] License fee of $615 (non-refundable), payable online or by check to Montgomery County Government. The fee, and DPS permit fees, are waived if you commit to renting the ADU at or below 65% of Area Median Income for 10 years (Bill 41-26).
[ ] List of every ADU you own or hold a license for in Montgomery County.
[ ] Site sketch showing the ADU location, entrance, and the on-site parking space (or a statement that the lot is within one-half mile of a Metrorail or Purple Line station).
[ ] Floor plan with gross floor area of the ADU and the principal dwelling.

PUBLIC NOTICE
[ ] Within 5 business days of acceptance, DHCA mails the notice sign. Post it in the front yard, facing the street and readable from the sidewalk, for 30 consecutive days.
[ ] After day 30, submit the signed Affidavit of Posting with a dated photograph. Missing photographs are the most common reason the affidavit is returned.
[ ] Neighbors may submit comments during the posting period. Comments alleging a zoning violation are referred to DPS.

AFTER APPROVAL
[ ] DHCA issues an approval letter. Submit it with your DPS building permit application.
[ ] After DPS final inspection, schedule the DHCA housing code inspection. The license is issued only after both pass.
[ ] Licenses renew annually. Renting before the license is issued may result in a Class A civil citation of $500 per day.`;

/** A flat image scan: the text layer holds only a few stray characters. */
const SCANNED_VARIANCE_TEXT = `BOA  A-6~1 7   .  0F APP .ALS
  ~  .   . 4  2026
  [scan]   p.1`;

export const SAMPLE_DOCS: readonly SampleDoc[] = [
  {
    id: "zta-26-06",
    shortLabel: "DPS ADU Guidelines",
    title: "DPS Accessory Dwelling Unit Guidelines, Oct 2026 (ZTA 26-06)",
    issuer: "Department of Permitting Services",
    pageCount: 9,
    text: ZTA_26_06_TEXT,
  },
  {
    id: "dhca-class3",
    shortLabel: "DHCA Class 3 Checklist",
    title: "DHCA Chapter 29 Class 3 ADU Licensing Checklist",
    issuer: "Department of Housing and Community Affairs",
    pageCount: 3,
    text: DHCA_CLASS3_TEXT,
  },
  {
    id: "scanned-variance",
    shortLabel: "Scanned Variance Filing",
    title: "Board of Appeals Variance Filing A-6617 (scanned)",
    issuer: "Board of Appeals",
    pageCount: 14,
    text: SCANNED_VARIANCE_TEXT,
  },
];

export function getSampleDoc(id: string): SampleDoc | undefined {
  return SAMPLE_DOCS.find((doc) => doc.id === id);
}

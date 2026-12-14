// OBIS reindexes records. Resolve the CAS catalogue IDs independently
// of the pinned evidence snapshot. Checked 14 December 2026.
const occurrenceIds: Record<string, string> = {
  "urn:catalog:CAS:SU(ICH):21615": "b020819b-45ff-4342-b767-740cf9238671",
  "urn:catalog:CAS:ICH:52211": "7b37ea0b-cb9d-4a34-8c69-6070eff0dccb",
  "urn:catalog:CAS:ICH:32862": "401d0e8a-b8c3-4436-becb-746a960ca802",
  "urn:catalog:CAS:ICH:46386": "50d4144b-2632-4de8-b4c9-ed09d24aacbb",
  "urn:catalog:CAS:ICH:52679": "a5a261ad-50c8-44fb-95c2-75885cda7f49",
  "urn:catalog:CAS:ICH:45860": "fcaa2ee2-1d0c-4482-b5ae-12c3b814b33b",
  "urn:catalog:CAS:ICH:51976": "9a24cb2c-35f3-4a80-be83-2092d3dbd5c6",
  "urn:catalog:CAS:ICH:51977": "20926a3a-ff17-4e4a-a638-80f2e00627b8",
  "urn:catalog:CAS:ICH:51752": "fc7006bf-b000-473b-a52d-44de29f45cab",
  "urn:catalog:CAS:ICH:82066": "86d3134e-bf05-458e-8a50-1356f855ff9c",
  "urn:catalog:CAS:ICH:32861": "84973c42-fee0-4251-9381-029faea6b603",
  "urn:catalog:CAS:SU(ICH):21728": "b8e1ed96-3124-4333-8e5c-343c83d36313",
};

export function caviteRecordLink(record: { id: string; sourceUrl: string }) {
  const uuid = occurrenceIds[record.id];
  return uuid ? "https://obis.org/occurrence/" + uuid : record.sourceUrl;
}

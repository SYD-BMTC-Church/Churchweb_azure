// Google Calendar IDs (without the @group.calendar.google.com suffix) that the
// site is allowed to read. Extra IDs can be added with the EXTRA_CALENDAR_IDS
// environment variable (comma separated) without changing code.
export const CALENDAR_IDS = [
  "c_56a6e0c46fa5f864d1689c4c64d903df60090f3748e6c8f8fe373fb5fb5ba73c",
  "c_006dcca0d08d706b39da31d4f09a25289f56c71d50be6fbd027631cd21fba6e5",
  "c_09e72818dd2eee3e5af4a59b53842a559ef129e64601d195e254c733021c979",
  "c_12c0c33444baf1460937e3ffe666d0db8e4270b7afc3e2dc38d8351a489997b4",
  "c_5f03a325a4b60f2572185205aa8a0cb5e9feff5db62aa03d67470f08061fc95d",
  "c_8afaaf875b76d8dd4fcbb69fd2e68759f41679e43e7d75a27b84d4f6758348f6",
  "c_ad213ef183b68d1376a7d5f73fae7f2bafd88240bc5e8c29af91fff6731df93f",
  "c_afa76cbdf84dbd4a161f0bc911d79ce6e2454b3066edc22997431367b543b823",
];

const SUFFIX = "@group.calendar.google.com";

export function isAllowedCalendar(calendarId: string): boolean {
  const extra = (process.env.EXTRA_CALENDAR_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bare = calendarId.endsWith(SUFFIX) ? calendarId.slice(0, -SUFFIX.length) : calendarId;
  return [...CALENDAR_IDS, ...extra].some((id) => id === bare || id + SUFFIX === calendarId);
}

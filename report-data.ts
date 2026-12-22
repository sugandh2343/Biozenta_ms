export const columns = [
  "draft",
  "approved",
  "variant",
  "subject",
  "recipients",
  "accepted",
  "uncertain",
  "delivered",
  "bounced",
  "opened",
  "clicked",
];

export function filterResults(
  rows: any[],
  filter: string,
  from: string,
  to: string,
) {
  return rows.filter(
    (x) =>
      x.subject.toLowerCase().includes(filter.toLowerCase()) &&
      (!from || x.approved >= from) &&
      (!to || (x.approved && x.approved <= to)),
  );
}

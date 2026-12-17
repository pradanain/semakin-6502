const TITLE_STYLE = {
  fontWeight: 'bold',
  fontSize: 14,
  color: '#1F2937',
};

const SECTION_STYLE = {
  fontWeight: 'bold',
  backgroundColor: '#FEF3C7',
  color: '#92400E',
};

const HEADER_STYLE = {
  fontWeight: 'bold',
  backgroundColor: '#E5E7EB',
  color: '#1F2937',
};

const spanRow = (value, style = {}) => [{ value, columnSpan: 4, ...style }, null, null, null];

export const missedReportsColumns = [{ width: 6 }, { width: 30 }, { width: 18 }, { width: 22 }];

export function buildMissedReportsSheet({ sections, printedAt, daysSince, formatReportDate }) {
  const rows = [
    spanRow('BADAN PUSAT STATISTIK', TITLE_STYLE),
    spanRow('KABUPATEN BULUNGAN', TITLE_STYLE),
    spanRow('Status Laporan Harian Pegawai', { ...TITLE_STYLE, fontSize: 16 }),
    spanRow(`Dicetak pada: ${printedAt}`),
    [null, null, null, null],
  ];

  sections.forEach(({ title, users }) => {
    rows.push(spanRow(title, SECTION_STYLE));
    rows.push(
      ['No', 'Nama', 'Belum Melapor', 'Terakhir Melapor'].map((value) => ({
        value,
        ...HEADER_STYLE,
      }))
    );
    users.forEach((user, index) => {
      rows.push([
        index + 1,
        user.nama || '-',
        user.lastDate ? `${daysSince(user.lastDate)} hari` : '-',
        user.lastDate ? formatReportDate(user.lastDate) : 'Belum Pernah',
      ]);
    });
    rows.push([null, null, null, null]);
  });

  return rows;
}

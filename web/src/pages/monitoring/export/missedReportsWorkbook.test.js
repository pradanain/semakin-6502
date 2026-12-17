import { buildMissedReportsSheet, missedReportsColumns } from './missedReportsWorkbook';

describe('buildMissedReportsSheet', () => {
  it('keeps the report headings, sections, rows, and widths', () => {
    const rows = buildMissedReportsSheet({
      printedAt: 'Senin, 31 Agustus 2026',
      daysSince: () => 3,
      formatReportDate: () => '28 Agustus 2026',
      sections: [
        {
          title: 'Belum Melapor 3+ Hari',
          users: [{ nama: 'Pegawai Satu', lastDate: '2026-08-28T00:00:00.000Z' }],
        },
      ],
    });

    expect(rows[0][0]).toMatchObject({ value: 'BADAN PUSAT STATISTIK', columnSpan: 4 });
    expect(rows[5][0]).toMatchObject({ value: 'Belum Melapor 3+ Hari', columnSpan: 4 });
    expect(rows[6].map((cell) => cell.value)).toEqual([
      'No',
      'Nama',
      'Belum Melapor',
      'Terakhir Melapor',
    ]);
    expect(rows[7]).toEqual([1, 'Pegawai Satu', '3 hari', '28 Agustus 2026']);
    expect(missedReportsColumns.map((column) => column.width)).toEqual([6, 30, 18, 22]);
  });
});

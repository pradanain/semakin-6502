import { AlertCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FaFileExcel, FaFilePdf } from 'react-icons/fa';

import { buildMissedReportsSheet, missedReportsColumns } from './export/missedReportsWorkbook';
import Spinner from '../../components/Spinner';
import Button from '../../components/ui/Button';
import apiClient, { isRequestCanceled } from '../../lib/apiClient';
import { EXCLUDED_MONITORING_NAMES } from '../../modules/monitoring/constants';
import exportFileName from '../../utils/exportFileName';
import formatDate from '../../utils/formatDate';
import formatWita from '../../utils/formatWita';
import getHolidays from '../../utils/holidays';

const DEFAULT_DATA = { day1: [], day3: [], day7: [] };

const MissedReportsPage = () => {
  const [data, setData] = useState(DEFAULT_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [lastUpdate, setLastUpdate] = useState('');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const filterExcluded = useCallback(
    (list) =>
      Array.isArray(list)
        ? list.filter((item) => !EXCLUDED_MONITORING_NAMES.includes(item?.nama))
        : [],
    []
  );

  const filteredData = useMemo(
    () => ({
      day1: filterExcluded(data.day1),
      day3: filterExcluded(data.day3),
      day7: filterExcluded(data.day7),
    }),
    [data, filterExcluded]
  );

  useEffect(() => {
    let activeController = null;
    const fetchData = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      try {
        const [reportRes, updateRes] = await Promise.all([
          apiClient.get('/monitoring/laporan/terlambat', { signal: controller.signal }),
          apiClient.get('/monitoring/last-update', { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        const day1 = filterExcluded(reportRes?.data?.day1);
        const day3 = filterExcluded(reportRes?.data?.day3);
        const day7 = filterExcluded(reportRes?.data?.day7);
        setData({ ...DEFAULT_DATA, day1, day3, day7 });

        const now = new Date();
        const y = now.getFullYear();
        const all = [...getHolidays(y - 1), ...getHolidays(y), ...getHolidays(y + 1)];
        setHolidays(all);

        if (updateRes?.data?.fetchedAt) {
          setLastUpdate(updateRes.data.fetchedAt);
        } else if (updateRes?.headers?.date || reportRes?.headers?.date) {
          const h = updateRes?.headers?.date || reportRes?.headers?.date;
          setLastUpdate(new Date(h).toISOString());
        } else if (updateRes?.data?.lastUpdate) {
          setLastUpdate(updateRes.data.lastUpdate);
        } else {
          setLastUpdate(new Date().toISOString());
        }
        setError(false);
      } catch (error) {
        if (isRequestCanceled(error)) return;
        setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    fetchData();
    const intervalId = setInterval(fetchData, 60000);
    return () => {
      activeController?.abort();
      clearInterval(intervalId);
    };
  }, [filterExcluded]);

  const formatToday = () =>
    new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

  const [holidays, setHolidays] = useState([]);
  const holidaySet = useMemo(() => new Set(holidays), [holidays]);

  const daysSince = (iso) => {
    if (!iso) return 0;
    const to = new Date();
    const from = new Date(iso);
    to.setHours(0, 0, 0, 0);
    from.setHours(0, 0, 0, 0);
    if (to <= from) return 0;
    const MS = 86400000;
    const days = Math.floor((to - from) / MS);
    const fullWeeks = Math.floor(days / 7);
    let workdays = fullWeeks * 5;
    let rem = days % 7;

    let dow = (from.getDay() + 1) % 7;
    for (let i = 0; i < rem; i++) {
      if (dow !== 0 && dow !== 6) workdays += 1;
      dow = (dow + 1) % 7;
    }

    for (let i = 1; i <= days; i++) {
      const cur = new Date(from.getTime() + i * MS);
      const isWeekend = cur.getDay() === 0 || cur.getDay() === 6;
      if (!isWeekend) {
        const y = cur.getFullYear();
        const m = String(cur.getMonth() + 1).padStart(2, '0');
        const d = String(cur.getDate()).padStart(2, '0');
        if (holidaySet.has(`${y}-${m}-${d}`)) workdays -= 1;
      }
    }
    return workdays;
  };

  const exportToPDF = async () => {
    setExportingPdf(true);
    try {
      const [{ default: jsPDF }, autoTableModule] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const autoTable = autoTableModule.default || autoTableModule;

      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'pt',
        format: 'A4',
      });
      const pageWidth = doc.internal.pageSize.getWidth();
      const logo = new Image();
      logo.src = '/logo.png';

      logo.onload = () => {
        doc.addImage(logo, 'PNG', 40, 30, 40, 40);

        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('BADAN PUSAT STATISTIK', 95, 45);
        doc.text('KABUPATEN BULUNGAN', 95, 63);

        doc.setFontSize(16);
        doc.setFont('helvetica', 'bold');
        doc.text('Status Laporan Harian Pegawai', pageWidth / 2, 95, {
          align: 'center',
        });

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Dicetak pada: ${formatToday()}`, pageWidth / 2, 112, {
          align: 'center',
        });

        let y = 130;

        const sections = [
          {
            title: 'Belum Melapor 1+ Hari',
            data: filteredData.day1 ?? [],
            fill: [253, 230, 138],
            accent: [180, 83, 9],
          },
          {
            title: 'Belum Melapor 3+ Hari',
            data: filteredData.day3 ?? [],
            fill: [254, 215, 170],
            accent: [194, 65, 12],
          },
          {
            title: 'Belum Melapor 7+ Hari',
            data: filteredData.day7 ?? [],
            fill: [254, 202, 202],
            accent: [185, 28, 28],
          },
        ];

        sections.forEach(({ title, data, fill, accent }) => {
          autoTable(doc, {
            startY: y,
            head: [[title]],
            theme: 'plain',
            headStyles: {
              fontStyle: 'bold',
              textColor: accent,
              fontSize: 12,
            },
            styles: {
              fontStyle: 'bold',
              halign: 'left',
            },
          });

          const rows = data.map((u, i) => [
            i + 1,
            u.nama,
            u.lastDate ? `${daysSince(u.lastDate)} hari` : '-',
            u.lastDate ? formatDate(u.lastDate) : 'Belum Pernah',
          ]);

          autoTable(doc, {
            startY: doc.lastAutoTable.finalY + 4,
            head: [['No', 'Nama', 'Belum Melapor', 'Terakhir Melapor']],
            body: rows,
            theme: 'striped',
            styles: {
              fontSize: 9,
              cellPadding: { top: 4, bottom: 4, left: 6, right: 6 },
            },
            headStyles: {
              fillColor: fill,
              textColor: [31, 41, 55],
              fontStyle: 'bold',
            },
            columnStyles: {
              0: { halign: 'center', cellWidth: 28 },
            },
            alternateRowStyles: {
              fillColor: [245, 245, 245],
            },
          });

          y = doc.lastAutoTable.finalY + 16;
        });

        const pages = doc.internal.getNumberOfPages();
        for (let i = 1; i <= pages; i++) {
          doc.setPage(i);
          const w = doc.internal.pageSize.getWidth();
          const h = doc.internal.pageSize.getHeight();
          doc.setFontSize(8);
          doc.setTextColor(100);
          doc.text('Sumber: SEMAKIN 6502', 40, h - 16, { align: 'left' });
          doc.text(`Halaman ${i} dari ${pages}`, w / 2, h - 16, { align: 'center' });
        }

        const name = `${exportFileName('LaporanTerlambat')}.pdf`;
        doc.save(name);
        setExportingPdf(false);
      };
      logo.onerror = () => {
        setExportingPdf(false);
      };
    } catch {
      setExportingPdf(false);
    }
  };

  const exportToExcel = async () => {
    setExportingExcel(true);
    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser');

      const now = new Date();
      const todayStr = now.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

      const sheetData = buildMissedReportsSheet({
        printedAt: todayStr,
        daysSince,
        formatReportDate: formatDate,
        sections: [
          { title: 'Belum Melapor 1+ Hari', users: filteredData.day1 ?? [] },
          { title: 'Belum Melapor 3+ Hari', users: filteredData.day3 ?? [] },
          { title: 'Belum Melapor 7+ Hari', users: filteredData.day7 ?? [] },
        ],
      });
      const name = `${exportFileName('LaporanTerlambat')}.xlsx`;
      await writeExcelFile(sheetData, {
        columns: missedReportsColumns,
        sheet: 'Status_Pelaporan',
      }).toFile(name);
    } catch {
      // The global transport does not handle client-side export errors.
    } finally {
      setExportingExcel(false);
    }
  };

  const Card = ({ title, count, color, children }) => (
    <div
      className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-5 space-y-4 border-l-4"
      style={{ borderColor: color }}
    >
      <div className="flex justify-between items-center">
        <h2 className="text-base font-semibold text-gray-700 dark:text-white">{title}</h2>
        <span className="text-xl font-semibold" style={{ color }}>
          {count} Pegawai
        </span>
      </div>
      <div className="max-h-72 overflow-y-auto pr-1 custom-scrollbar">
        {count > 0 ? (
          children
        ) : (
          <p className="text-sm text-gray-400 italic">Semua pegawai telah melapor</p>
        )}
      </div>
    </div>
  );

  const badgeClassesFor = (days) => {
    if (days >= 7) return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200';
    if (days >= 3) return 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-200';
    return 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200';
  };

  const renderList = (users) => (
    <table className="min-w-full text-sm text-left text-gray-800 dark:text-gray-200">
      <thead className="sticky top-0 z-10 bg-gray-100 dark:bg-gray-700 text-xs font-semibold uppercase">
        <tr>
          <th className="px-4 py-2">Nama</th>
          <th className="px-4 py-2 text-right">Terakhir Melapor</th>
        </tr>
      </thead>
      <tbody>
        {users.map((u) => (
          <tr
            key={u.userId}
            className="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <td
              className="px-4 py-2 font-medium max-w-[240px] md:max-w-[280px] truncate"
              title={u.nama}
            >
              {u.nama}
            </td>
            <td className="px-4 py-2 text-right">
              {u.lastDate ? (
                (() => {
                  const d = daysSince(u.lastDate);
                  return (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full ${badgeClassesFor(
                        d
                      )}`}
                    >
                      {formatDate(u.lastDate)} • {d} hari lalu
                    </span>
                  );
                })()
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-full">
                  Belum pernah melapor
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-6 space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-6 h-6 text-red-500" />
          <h1 className="text-2xl font-bold text-gray-800 dark:text-white">
            Status Laporan Harian Pegawai
          </h1>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto md:justify-end">
          <Button
            onClick={exportToExcel}
            loading={exportingExcel}
            variant="success"
            className="w-full sm:w-auto justify-center gap-2"
          >
            <FaFileExcel className="w-4 h-4" />
            <span className="text-sm font-semibold">.xlsx</span>
          </Button>
          <Button
            onClick={exportToPDF}
            loading={exportingPdf}
            variant="danger"
            className="w-full sm:w-auto justify-center gap-2"
          >
            <FaFilePdf className="w-4 h-4" />
            <span className="text-sm font-semibold">.pdf</span>
          </Button>
        </div>
      </div>

      {lastUpdate && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Data diambil pada <strong>{formatWita(lastUpdate)}</strong>
        </p>
      )}

      {error && (
        <div className="p-4 bg-red-100 text-red-700 rounded-md text-center">
          Gagal memuat data. Silakan coba beberapa saat lagi.
        </div>
      )}

      {loading ? (
        <div className="flex justify-center items-center h-40">
          <Spinner className="w-6 h-6 text-gray-500" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card
            title="Belum Melapor 1+ Hari"
            count={filteredData.day1?.length ?? 0}
            color="#f59e0b"
          >
            {renderList(filteredData.day1 ?? [])}
          </Card>
          <Card
            title="Belum Melapor 3+ Hari"
            count={filteredData.day3?.length ?? 0}
            color="#ea580c"
          >
            {renderList(filteredData.day3 ?? [])}
          </Card>
          <Card
            title="Belum Melapor 7+ Hari"
            count={filteredData.day7?.length ?? 0}
            color="#ef4444"
          >
            {renderList(filteredData.day7 ?? [])}
          </Card>
        </div>
      )}
    </div>
  );
};

export default MissedReportsPage;

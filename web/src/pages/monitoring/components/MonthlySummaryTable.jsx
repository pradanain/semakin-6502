import getProgressColor from '../../../utils/progressColor';
import { useAuth } from '../../auth/useAuth';

const MonthlySummaryTable = ({ data = [] }) => {
  const { user: currentUser } = useAuth();
  return (
    <div className="overflow-x-auto w-full mt-4 rounded-md border border-gray-200 dark:border-gray-700 shadow bg-white dark:bg-gray-900 max-h-[65vh]">
      <table className="min-w-[900px] w-full table-fixed text-sm border-collapse">
        <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800 z-20 border-b border-gray-300 dark:border-gray-700">
          <tr>
            <th className="sticky left-0 z-30 bg-white dark:bg-gray-900 p-2 text-left font-bold border-l border-r border-gray-300 dark:border-gray-700 w-48 md:w-60">
              Nama
            </th>
            <th className="px-2 py-2 border-r text-center font-semibold w-24">Tugas Selesai</th>
            <th className="px-2 py-2 border-r text-center font-semibold w-24">Total Tugas</th>
            <th className="px-2 py-2 border-r text-center font-semibold w-28">Total Laporan</th>
            <th className="px-2 py-2 border-r text-center font-semibold w-40">Capaian</th>
          </tr>
        </thead>
        <tbody>
          {!Array.isArray(data) || data.length === 0 ? (
            <tr>
              <td colSpan={5} className="p-4 text-center text-gray-500">
                Belum ada data
              </td>
            </tr>
          ) : (
            data.map((u) => {
              const isCurrentUser =
                currentUser && (u.userId === currentUser.id || u.nama === currentUser.nama);
              const progressColor = getProgressColor;
              return (
                <tr
                  key={u.userId}
                  className={`text-center transition-colors duration-200 border-b border-gray-200 dark:border-gray-700 odd:bg-gray-50/60 dark:odd:bg-gray-800/40 ${isCurrentUser ? 'bg-yellow-50 dark:bg-yellow-900 border-l-4 border-yellow-400' : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                >
                  <td
                    className="sticky left-0 bg-white dark:bg-gray-800 z-10 px-4 py-2 text-left font-semibold border-l border-r border-gray-300 dark:border-gray-700 w-60 md:w-72 whitespace-nowrap overflow-hidden text-ellipsis"
                    title={u.nama}
                  >
                    {u.nama}
                  </td>
                  <td className="px-2 py-2 border-r text-center tabular-nums w-24">{u.selesai}</td>
                  <td className="px-2 py-2 border-r text-center tabular-nums w-24">{u.total}</td>
                  <td className="px-2 py-2 border-r text-center tabular-nums w-28">
                    {u.laporan ?? 0}
                  </td>
                  <td className="px-2 py-2 border-r space-y-1 w-40">
                    <span
                      className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full text-center ${
                        u.persen >= 80
                          ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
                          : u.persen >= 50
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                            : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'
                      }`}
                    >
                      {u.persen}%
                    </span>
                    <div
                      role="progressbar"
                      aria-valuenow={u.persen}
                      aria-valuemin="0"
                      aria-valuemax="100"
                      className="w-28 mx-auto bg-gray-200 dark:bg-gray-700 rounded h-2 overflow-hidden"
                    >
                      <div
                        className={`${progressColor(u.persen)} h-2 transition-all duration-300`}
                        style={{ width: `${u.persen}%` }}
                      />
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};

export default MonthlySummaryTable;

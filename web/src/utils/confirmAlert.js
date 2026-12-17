import Swal from 'sweetalert2';

const sharedBaseOptions = {
  heightAuto: false,
  width: 400,
};

const lightThemeOptions = {
  confirmButtonColor: '#2563eb',
  cancelButtonColor: '#d1d5db',
  background: '#ffffff',
  color: '#111827',
};

const darkThemeOptions = {
  confirmButtonColor: '#3b82f6',
  cancelButtonColor: '#4b5563',
  background: '#1f2937',
  color: '#f9fafb',
};

function getActiveThemeOptions() {
  const root = typeof document !== 'undefined' ? document.documentElement : null;

  if (root && root.classList.contains('dark')) {
    return darkThemeOptions;
  }

  return lightThemeOptions;
}

export default function confirmAlert(options = {}) {
  return Swal.fire({
    showCancelButton: true,
    confirmButtonText: 'Ya',
    cancelButtonText: 'Batal',
    ...sharedBaseOptions,
    ...getActiveThemeOptions(),
    ...options,
  });
}

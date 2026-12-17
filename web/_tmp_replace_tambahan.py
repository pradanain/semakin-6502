from pathlib import Path
p = Path(r"src/pages/tambahan/TugasTambahanDetailPage.jsx")
text = p.read_text()
old = """              <div>
                <Label htmlFor=\"laporanStatus\">
                  Status <span className=\"text-red-500\">*</span>
                </Label>
                <select
                  id=\"laporanStatus\"
                  value={laporanForm.status}
                  onChange={(e) => {
                    const newStatus = e.target.value;
                    const shouldClearBukti = newStatus !== STATUS.SELESAI_DIKERJAKAN;
                    setLaporanForm((prev) => ({
                      ...prev,
                      status: newStatus,
                      ...(shouldClearBukti ? { buktiLink: '' } : {}),
                    }));
                  }}
                  onBlur={() => setLaporanTouched((t) => ({ ...t, status: true }))}
                  required
                  aria-invalid={Boolean(laporanErrors.status) && Boolean(laporanTouched.status)}
                  aria-describedby=\"err-laporan-status\"
                  className={`form-input ${
                    laporanErrors.status && laporanTouched.status
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                      : ''
                  }`}
                >
                  <option value={STATUS.BELUM}>{formatStatus(STATUS.BELUM)}</option>
                  <option value={STATUS.SEDANG_DIKERJAKAN}>
                    {formatStatus(STATUS.SEDANG_DIKERJAKAN)}
                  </option>
                  <option value={STATUS.SELESAI_DIKERJAKAN}>
                    {formatStatus(STATUS.SELESAI_DIKERJAKAN)}
                  </option>
                </select>
                <FieldError
                  id=\"err-laporan-status\"
                  message={laporanTouched.status ? laporanErrors.status : ''}
                />
              </div>

              {laporanForm.status === STATUS.SELESAI_DIKERJAKAN && (
                <div className=\"col-span-1 md:col-span-2\">
                  <Label htmlFor=\"buktiLink\">
                    Link Bukti
                    {shouldRequireBuktiLink(laporanForm.status) && (
                      <span className=\"text-red-500\">*</span>
                    )}
                  </Label>
                  <Input
                    id=\"buktiLink\"
                    type=\"url\"
                    value={laporanForm.buktiLink}
                    onChange={(e) =>
                      setLaporanForm({
                        ...laporanForm,
                        buktiLink: e.target.value,
                      })
                    }
                    onBlur={() => setLaporanTouched((t) => ({ ...t, buktiLink: true }))}
                    placeholder=\"https://...\"
                    required={shouldRequireBuktiLink(laporanForm.status)}
                    aria-invalid={
                      Boolean(laporanErrors.buktiLink) && Boolean(laporanTouched.buktiLink)
                    }
                    aria-describedby=\"err-laporan-bukti\"
                    className={
                      (laporanErrors.buktiLink && laporanTouched.buktiLink
                        ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                        : '') +
                      'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                    }
                  />
                  <FieldError
                    id=\"err-laporan-bukti\"
                    message={laporanTouched.buktiLink ? laporanErrors.buktiLink : ''}
                  />
                </div>
              )}
              <div className=\"col-span-1 md:col-span-2\">
                <Label htmlFor=\"laporanProgress\">Progres Tugas (%)</Label>
                <Input
                  id=\"laporanProgress\"
                  type=\"number\"
                  min=\"0\"
                  max=\"100\"
                  value={laporanForm.progressPercent}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '') {
                      setLaporanForm({
                        ...laporanForm,
                        progressPercent: '',
                      });
                      return;
                    }
                    const num = Number(value);
                    if (Number.isNaN(num)) return;
                    const clamped = Math.min(100, Math.max(0, num));
                    setLaporanForm({
                      ...laporanForm,
                      progressPercent: String(clamped),
                    });
                  }}
                  onBlur={() => setLaporanTouched((t) => ({ ...t, progressPercent: true }))}
                  placeholder=\"Contoh: 25\"
                  aria-invalid={
                    Boolean(laporanErrors.progressPercent) &&
                    Boolean(laporanTouched.progressPercent)
                  }
                  aria-describedby=\"err-laporan-progress\"
                  className={
                    (laporanErrors.progressPercent && laporanTouched.progressPercent
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                      : '') +
                    'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                  }
                />
                <FieldError
                  id=\"err-laporan-progress\"
                  message={laporanTouched.progressPercent ? laporanErrors.progressPercent : ''}
                />
              </div>
"""
new = """              <div className=\"col-span-1 md:col-span-2 lg:col-span-1 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-3\">
                <div className=\"grid gap-3\">
                  <div className=\"space-y-1\">
                    <Label htmlFor=\"laporanStatus\">
                      Status <span className=\"text-red-500\">*</span>
                    </Label>
                    <select
                      id=\"laporanStatus\"
                      value={laporanForm.status}
                      onChange={(e) => {
                        const newStatus = e.target.value;
                        const shouldClearBukti = newStatus !== STATUS.SELESAI_DIKERJAKAN;
                        setLaporanForm((prev) => ({
                          ...prev,
                          status: newStatus,
                          ...(shouldClearBukti ? { buktiLink: '' } : {}),
                        }));
                      }}
                      onBlur={() => setLaporanTouched((t) => ({ ...t, status: true }))}
                      required
                      aria-invalid={Boolean(laporanErrors.status) && Boolean(laporanTouched.status)}
                      aria-describedby=\"err-laporan-status\"
                      className={`form-input ${
                        laporanErrors.status && laporanTouched.status
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : ''
                      }`}
                    >
                      <option value={STATUS.BELUM}>{formatStatus(STATUS.BELUM)}</option>
                      <option value={STATUS.SEDANG_DIKERJAKAN}>
                        {formatStatus(STATUS.SEDANG_DIKERJAKAN)}
                      </option>
                      <option value={STATUS.SELESAI_DIKERJAKAN}>
                        {formatStatus(STATUS.SELESAI_DIKERJAKAN)}
                      </option>
                    </select>
                    <FieldError
                      id=\"err-laporan-status\"
                      message={laporanTouched.status ? laporanErrors.status : ''}
                    />
                  </div>

                  {laporanForm.status === STATUS.SELESAI_DIKERJAKAN && (
                    <div className=\"space-y-1\">
                      <Label htmlFor=\"buktiLink\">
                        Link Bukti
                        {shouldRequireBuktiLink(laporanForm.status) && (
                          <span className=\"text-red-500\">*</span>
                        )}
                      </Label>
                      <Input
                        id=\"buktiLink\"
                        type=\"url\"
                        value={laporanForm.buktiLink}
                        onChange={(e) =>
                          setLaporanForm({
                            ...laporanForm,
                            buktiLink: e.target.value,
                          })
                        }
                        onBlur={() => setLaporanTouched((t) => ({ ...t, buktiLink: true }))}
                        placeholder=\"https://...\"
                        required={shouldRequireBuktiLink(laporanForm.status)}
                        aria-invalid={
                          Boolean(laporanErrors.buktiLink) && Boolean(laporanTouched.buktiLink)
                        }
                        aria-describedby=\"err-laporan-bukti\"
                        className={
                          (laporanErrors.buktiLink && laporanTouched.buktiLink
                            ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                            : '') +
                          'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                        }
                      />
                      <FieldError
                        id=\"err-laporan-bukti\"
                        message={laporanTouched.buktiLink ? laporanErrors.buktiLink : ''}
                      />
                    </div>
                  )}

                  <div className=\"space-y-1\">
                    <Label htmlFor=\"laporanProgress\">Progres Tugas (%)</Label>
                    <Input
                      id=\"laporanProgress\"
                      type=\"number\"
                      min=\"0\"
                      max=\"100\"
                      value={laporanForm.progressPercent}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '') {
                          setLaporanForm({
                            ...laporanForm,
                            progressPercent: '',
                          });
                          return;
                        }
                        const num = Number(value);
                        if (Number.isNaN(num)) return;
                        const clamped = Math.min(100, Math.max(0, num));
                        setLaporanForm({
                          ...laporanForm,
                          progressPercent: String(clamped),
                        });
                      }}
                      onBlur={() => setLaporanTouched((t) => ({ ...t, progressPercent: true }))}
                      placeholder=\"Contoh: 25\"
                      aria-invalid={
                        Boolean(laporanErrors.progressPercent) &&
                        Boolean(laporanTouched.progressPercent)
                      }
                      aria-describedby=\"err-laporan-progress\"
                      className={
                        (laporanErrors.progressPercent && laporanTouched.progressPercent
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                          : '') +
                        'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                      }
                    />
                    <FieldError
                      id=\"err-laporan-progress\"
                      message={laporanTouched.progressPercent ? laporanErrors.progressPercent : ''}
                    />
                  </div>
                </div>
              </div>
"""
if old not in text:
    raise SystemExit('pattern not found')
p.write_text(text.replace(old, new))

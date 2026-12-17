import { useCallback, useEffect, useRef, useState } from 'react';

const cloneValue = (value) => {
  if (value === null || value === undefined) return value;
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
};

const isBrowser = typeof window !== 'undefined';

const readPersistedValue = (storageKey) => {
  if (!storageKey || !isBrowser) return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`Failed to read modal draft "${storageKey}"`, err);
    return null;
  }
};

const writePersistedValue = (storageKey, value) => {
  if (!storageKey || !isBrowser) return;
  try {
    if (value === null) {
      window.sessionStorage.removeItem(storageKey);
    } else {
      window.sessionStorage.setItem(storageKey, JSON.stringify(value));
    }
  } catch (err) {
    console.warn(`Failed to persist modal draft "${storageKey}"`, err);
  }
};

export default function useModalForm(initialForm, options = {}) {
  const persistKeyInput = typeof options.persistKey === 'string' ? options.persistKey.trim() : '';
  const storageKey = persistKeyInput ? `modal:${persistKeyInput}` : null;

  const initialSnapshot = cloneValue(initialForm);
  const initialRef = useRef(initialSnapshot);

  const persistedInitial = readPersistedValue(storageKey);
  const baseInitial =
    persistedInitial !== null && persistedInitial !== undefined
      ? persistedInitial
      : initialRef.current;

  const [showForm, setShowForm] = useState(false);
  const [editingState, setEditingState] = useState(null);
  const editingRef = useRef(editingState);
  const [form, setFormState] = useState(() => cloneValue(baseInitial));
  const [, setDraftState] = useState(() => cloneValue(baseInitial));
  const createDraftRef = useRef(cloneValue(baseInitial));

  useEffect(() => {
    initialRef.current = cloneValue(initialForm);
  }, [initialForm]);

  const updateEditing = useCallback((value) => {
    editingRef.current = value;
    setEditingState(value);
  }, []);

  const persistDraftIfNeeded = useCallback(
    (value) => {
      if (!storageKey || editingRef.current !== null) return;
      writePersistedValue(storageKey, value);
    },
    [storageKey]
  );

  const updateDraft = useCallback(
    (next, { persist = true } = {}) => {
      const cloned = cloneValue(next);
      setDraftState(cloned);
      if (editingRef.current === null) {
        createDraftRef.current = cloned;
        if (persist) persistDraftIfNeeded(cloned);
      }
    },
    [persistDraftIfNeeded]
  );

  const setForm = useCallback(
    (updater) => {
      setFormState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        updateDraft(next);
        return next;
      });
    },
    [updateDraft]
  );

  const loadLatestPersisted = useCallback(() => {
    if (!storageKey) return null;
    const persisted = readPersistedValue(storageKey);
    if (persisted !== null && persisted !== undefined) {
      createDraftRef.current = cloneValue(persisted);
    }
    return persisted;
  }, [storageKey]);

  const openCreate = useCallback(() => {
    updateEditing(null);
    const persisted = loadLatestPersisted();
    const baseSource = persisted ?? createDraftRef.current ?? initialRef.current;
    const base = cloneValue(baseSource);
    setFormState(base);
    updateDraft(base, { persist: false });
    setShowForm(true);
  }, [loadLatestPersisted, updateDraft, updateEditing]);

  const resetForm = useCallback(() => {
    const initial = cloneValue(initialRef.current);
    createDraftRef.current = cloneValue(initial);
    setFormState(initial);
    setDraftState(initial);
    if (storageKey) {
      writePersistedValue(storageKey, null);
    }
  }, [storageKey]);

  const openEdit = useCallback(
    (item, mapper = (v) => v) => {
      updateEditing(item);
      const mapped = mapper(item);
      const base = cloneValue(mapped);
      setFormState(base);
      setDraftState(base);
      setShowForm(true);
    },
    [updateEditing]
  );

  const closeForm = useCallback(
    (options = {}) => {
      const { reset = true } = options;
      setShowForm(false);
      updateEditing(null);
      if (reset) {
        resetForm();
      }
    },
    [resetForm, updateEditing]
  );

  return {
    showForm,
    form,
    setForm,
    editing: editingState,
    openCreate,
    openEdit,
    closeForm,
    resetForm,
  };
}

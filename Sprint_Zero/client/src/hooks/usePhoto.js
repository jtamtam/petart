// The create page's one photo: pre-check, upload, restore from ?photo=<id>, replace.
// The photo is null or { key, name, preview, status: 'checking' | 'accepted' | 'refused', photoId, photo, message, tip }.
// Adding a file always replaces the current photo. When several arrive, only the first is used.
import { useCallback, useEffect, useRef, useState } from 'react';
import { isHeic, precheck } from '@/lib/photoFiles.js';
import { ONE_PHOTO } from '@/lib/messages.js';

let nextKey = 0;
const newKey = () => `photo-${(nextKey += 1)}`;

const restoring = (id) => ({
  key: newKey(), name: '', preview: null, status: 'checking', photoId: id, photo: null, message: null, tip: null,
});

// initialId: a photo already checked (from ?photo=<id>), reloaded with GET /api/photos/:id
// once `ready` (the session is known, so the right caller asks for it).
export function usePhoto(api, initialId, ready = true) {
  const [current, setCurrent] = useState(() => (initialId ? restoring(initialId) : null));
  const [notice, setNotice] = useState(null); // "One photo per portrait..." after several files
  const [missing, setMissing] = useState(false); // the restored photo no longer exists
  const currentRef = useRef(current);
  currentRef.current = current;

  // Answers for a photo that has since been replaced are ignored (the key no longer matches).
  const update = useCallback((key, patch) => {
    setCurrent((c) => (c && c.key === key ? { ...c, ...patch } : c));
  }, []);

  const replace = useCallback((next) => {
    const old = currentRef.current;
    if (old?.preview) URL.revokeObjectURL(old.preview);
    setCurrent(next);
  }, []);

  // A file that fails the pre-check is never sent.
  const addFiles = useCallback(
    (fileList) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const file = files[0];
      setNotice(files.length > 1 ? ONE_PHOTO : null);
      setMissing(false);
      const base = { key: newKey(), name: file.name, preview: null, photoId: null, photo: null, message: null, tip: null };
      const refusal = precheck(file);
      if (refusal) {
        replace({ ...base, status: 'refused', ...refusal });
        return;
      }
      // HEIC usually can't be previewed in the browser, so it shows the file name until the server answers.
      replace({ ...base, status: 'checking', preview: isHeic(file) ? null : URL.createObjectURL(file) });
      api
        .uploadPhoto(file)
        .then(({ photo }) => update(base.key, { status: 'accepted', photo, photoId: photo.id }))
        .catch((err) =>
          update(base.key, { status: 'refused', message: err.message, tip: err.error === 'photo_refused' ? err.tip : null }),
        );
    },
    [api, update, replace],
  );

  const restoreStarted = useRef(false);
  useEffect(() => {
    const photo = currentRef.current;
    if (!ready || restoreStarted.current || !photo?.photoId) return;
    restoreStarted.current = true;
    api.getPhoto(photo.photoId).then(
      ({ photo: found }) => update(photo.key, { status: 'accepted', photo: found }),
      () => {
        setCurrent((c) => (c?.key === photo.key ? null : c));
        setMissing(true);
      },
    );
  }, [api, update, ready]);

  // Empties the area, for example when the server says the photo is gone.
  const clear = useCallback(() => {
    replace(null);
    setNotice(null);
  }, [replace]);

  // Free the local preview when the page goes away.
  useEffect(() => () => currentRef.current?.preview && URL.revokeObjectURL(currentRef.current.preview), []);

  return { photo: current, notice, missing, addFiles, clear };
}

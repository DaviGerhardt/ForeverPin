// ForeverPin - by revmpt
// Lado do Premiere (ExtendScript, ES3): importa a midia e coloca na timeline.
// Respostas em texto simples: "OK|..." ou "ERR|mensagem".

var FP_BIN_NAME = "ForeverPin";

function fp_ping() {
    return "OK|" + app.version;
}

function fp_err(msg) { return "ERR|" + msg; }

function fp_norm(p) {
    return String(p).replace(/\//g, "\\").toLowerCase();
}

function fp_getBin() {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
        var c = root.children[i];
        if (c && c.type === ProjectItemType.BIN && c.name === FP_BIN_NAME) return c;
    }
    return root.createBin(FP_BIN_NAME);
}

function fp_findInBin(bin, path) {
    var target = fp_norm(path);
    for (var i = 0; i < bin.children.numItems; i++) {
        var c = bin.children[i];
        try {
            if (c && c.type === ProjectItemType.CLIP && fp_norm(c.getMediaPath()) === target) return c;
        } catch (e) {}
    }
    return null;
}

function fp_getItem(path) {
    var bin = fp_getBin();
    var item = fp_findInBin(bin, path);
    if (item) return item;
    app.project.importFiles([path], true, bin, false);
    return fp_findInBin(bin, path);
}

// Algum clipe da trilha ocupa o intervalo [a, b)?
function fp_busy(track, a, b) {
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        var s = c.start.seconds, e = c.end.seconds;
        if (s < b - 0.0001 && e > a + 0.0001) return true;
    }
    return false;
}

function fp_addVideoTrack(seq) {
    try {
        app.enableQE();
        var qs = qe.project.getActiveSequence();
        // (qtd de video, depois da trilha, qtd de audio)
        qs.addTracks(1, seq.videoTracks.numTracks, 0);
        return true;
    } catch (e) {
        return false;
    }
}

function fp_findClipAt(track, t) {
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        if (Math.abs(c.start.seconds - t) < 0.05) return c;
    }
    return null;
}

function fp_motion(clip) {
    for (var i = 0; i < clip.components.numItems; i++) {
        var comp = clip.components[i];
        if (comp && (comp.matchName === "AE.ADBE Motion" || comp.displayName === "Motion" || comp.displayName === "Movimento")) return comp;
    }
    return null;
}

// path: arquivo local | isVideo: "1"/"0" | mode: "above" ou "fixed" | trackNum: 1..N
// dur: segundos para imagens | fit: "none" | "fit" | "fill" | w,h: tamanho original da midia
function fp_insert(path, isVideo, mode, trackNum, dur, fit, w, h) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return fp_err("Abra uma sequencia primeiro.");
        var item = fp_getItem(path);
        if (!item) return fp_err("Nao consegui importar o arquivo.");

        var length;
        if (isVideo !== "1") {
            dur = Number(dur) || 5;
            try { item.setInPoint(0, 4); } catch (e0) {}
            try { item.setOutPoint(dur, 4); } catch (e1) {}
            length = dur;
        } else {
            try { length = item.getOutPoint().seconds - item.getInPoint().seconds; } catch (e2) { length = 5; }
            if (!(length > 0)) length = 5;
        }

        var t = seq.getPlayerPosition().seconds;
        var tracks = seq.videoTracks;
        var idx;

        if (mode === "fixed") {
            idx = (Number(trackNum) || 1) - 1;
            while (idx >= tracks.numTracks) {
                if (!fp_addVideoTrack(seq)) return fp_err("A trilha V" + (idx + 1) + " nao existe.");
                tracks = seq.videoTracks;
            }
        } else {
            // "acima do video": primeira trilha livre acima do que esta na agulha
            var top = -1;
            for (var i = 0; i < tracks.numTracks; i++) {
                if (fp_busy(tracks[i], t, t + 0.001)) top = i;
            }
            idx = top + 1;
            while (idx < tracks.numTracks && fp_busy(tracks[idx], t, t + length)) idx++;
            if (idx >= tracks.numTracks) {
                if (!fp_addVideoTrack(seq)) return fp_err("Nao ha trilha livre acima. Crie uma trilha de video.");
                tracks = seq.videoTracks;
                if (idx >= tracks.numTracks) return fp_err("Nao ha trilha livre acima. Crie uma trilha de video.");
            }
        }

        var track = tracks[idx];
        track.overwriteClip(item, t);

        var clip = fp_findClipAt(track, t);
        if (clip && fit !== "none") {
            w = Number(w); h = Number(h);
            var fw = seq.frameSizeHorizontal, fh = seq.frameSizeVertical;
            if (w > 0 && h > 0 && fw > 0 && fh > 0) {
                var sx = fw / w, sy = fh / h;
                var s = (fit === "fill" ? Math.max(sx, sy) : Math.min(sx, sy)) * 100;
                var m = fp_motion(clip);
                if (m && m.properties.numItems > 1) {
                    try { m.properties[1].setValue(s, true); } catch (e3) {}
                }
            }
        }
        return "OK|V" + (idx + 1);
    } catch (e) {
        return fp_err(String(e));
    }
}

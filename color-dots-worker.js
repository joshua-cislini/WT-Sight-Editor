importScripts('color-dots-engine.js');

(function () {
  'use strict';

  let activeRunId = 0;
  let activeTimer = null;

  function clearActiveRun() {
    if (activeTimer !== null) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
  }

  self.onmessage = function (e) {
    const msg = e.data;
    if (!msg) return;

    if (msg.type === 'cancel') {
      activeRunId++;
      clearActiveRun();
      return;
    }

    if (msg.type === 'start') {
      clearActiveRun();
      const runId = msg.runId || ++activeRunId;
      activeRunId = runId;

      const imageData = {
        width: msg.width,
        height: msg.height,
        data: new Uint8ClampedArray(msg.buffer)
      };

      const session = self.ColorDotsEngine.createSession(imageData, msg.params || {});
      if (session.isEmpty) {
        self.postMessage({ type: 'done', runId, elements: [], count: 0 });
        return;
      }

      const tick = () => {
        if (activeRunId !== runId) return;
        const res = session.step(120);
        if (activeRunId !== runId) return;

        if (res.done) {
          self.postMessage({
            type: 'done',
            runId,
            elements: res.elements,
            count: res.elements.length
          });
          activeTimer = null;
        } else {
          self.postMessage({
            type: 'progress',
            runId,
            step: res.step,
            total: res.total,
            percent: res.percent,
            stage: res.stage
          });
          activeTimer = setTimeout(tick, 0);
        }
      };

      activeTimer = setTimeout(tick, 0);
    }
  };
})();

import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const exporter = new GLTFExporter();

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Экспортирует Three.js Object3D (одну модель или группу всей категории) в бинарный .glb.
 * @param {THREE.Object3D} object
 * @param {string} filename - имя файла без или с расширением .glb
 * @returns {Promise<number>} размер экспортированного файла в байтах
 */
export function exportToGLB(object, filename) {
  const safeName = filename.endsWith('.glb') ? filename : `${filename}.glb`;
  return new Promise((resolve, reject) => {
    exporter.parse(
      object,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          triggerDownload(blob, safeName);
          resolve(result.byteLength);
        } else {
          const json = JSON.stringify(result);
          const blob = new Blob([json], { type: 'application/json' });
          triggerDownload(blob, safeName.replace(/\.glb$/, '.gltf'));
          resolve(blob.size);
        }
      },
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    );
  });
}

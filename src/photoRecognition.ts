import '@tensorflow/tfjs-backend-cpu';
import { ready, setBackend } from '@tensorflow/tfjs-core';
import { load, type MobileNet } from '@tensorflow-models/mobilenet';
import { photoSubjects } from './photo-market';

let model: Promise<MobileNet> | undefined;

export async function recognizePhoto(file: File) {
  model ??= (async () => {
    await setBackend('cpu');
    await ready();
    return load({version:2,alpha:.5});
  })().catch(error => { model = undefined; throw error; });

  const detector = await model;
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 224;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    context.drawImage(bitmap,0,0,224,224);
    const predictions = await detector.classify(context.getImageData(0,0,224,224),4);
    for (const candidate of predictions) {
      if (candidate.probability < .16) break;
      const subject = photoSubjects.find(item => item.labels.test(candidate.className.toLowerCase()));
      if (subject) return subject;
    }
    return undefined;
  } finally {
    bitmap.close();
  }
}

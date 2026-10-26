# Training the helmet model (no Python, no code)

The helmet check is a small image classifier. For each rider on a motorcycle the
system crops the head and asks "helmet or no helmet?". You train it once, in the
browser, with your own footage. Nothing from this process is Python or goes into
your repo except three model files.

## 1. Collect training images from your own videos
1. Run the project and log in as an officer or admin.
2. On a camera that shows motorcycles, click the sliders button on the video.
3. Under **Helmet training data** click **Collect rider heads**. Keep AI detection on.
4. Let the video play. Every time the system sees a rider on a motorcycle it saves a
   crop of the rider's head (only heads at least 24 px wide, so useless tiny ones are skipped).
5. When you have a few hundred, click **Stop collecting**, then **Download zip**.
   Repeat on other cameras or other clips for variety (day/night, angles, different riders).

## 2. Sort the images
Unzip and move every image into one of two folders:
- `helmet`: the rider is clearly wearing a helmet
- `no_helmet`: bare head, cap, scarf or turban
Delete blurry, cut-off or unclear ones. Do not guess. Aim for **at least 150 to 300
images per class** and roughly equal numbers in each.

## 3. Train in Teachable Machine
1. Open https://teachablemachine.withgoogle.com and choose **Image Project**, then **Standard image model**.
2. Rename the two classes to exactly **helmet** and **no_helmet**.
3. For each class click **Upload**, choose the folder, and add the images.
4. Click **Train Model** and keep the tab open until it finishes.
5. Test it in the preview with a few images it has not seen (use a webcam or held-up photos).
   If it confuses the classes, add more varied images and train again.

## 4. Export and install
1. Click **Export Model**, choose the **TensorFlow.js** tab, then **Download my model**.
2. Unzip. You get `model.json`, `metadata.json` and a weights file (`weights.bin`).
3. Copy all three into `frontend/public/models/helmet/`.
4. Refresh the dashboard. The header should show **Helmet: on**.
   If it says "no model installed", the files are missing or in the wrong folder.

## 5. Use it
- On each camera's setup panel make sure **No helmet** is ticked.
- A violation is raised when the same motorcycle is judged "no helmet" with at least
  75% probability in two checks in a row. A rider on screen shows `· NO HELMET` or `· helmet ok`.
- Review the first results by hand. If it raises false alarms, add more images of the
  cases it got wrong (that exact camera angle and lighting) and retrain.

## Honest limits
- It only judges heads at least ~16 px wide. Distant riders are skipped, not guessed.
- It is only as good as your images. Footage from your own cameras works best.
- A classifier on a head crop is simpler than a full object-detection model (YOLO).
  A YOLO helmet model would be stronger but needs Python-based training; its exported
  ONNX file could still run in JavaScript later.
- A person must still review every violation. Never treat the output as final.

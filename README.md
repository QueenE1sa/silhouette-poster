# 剪影海报 · Silhouette

把照片里的主体提出来，放到一块纯色底上，再用同一个颜色填回原照片。两幅画面拼在一起，就能得到一张剪影海报。

[源文件](./index.html) · [第三方组件与许可](./engine/LICENSES.txt)

## 做一张海报

1. 打开网页，选一张示例照片，或将自己的 JPG、PNG、WebP 拖入画面。照片在浏览器本地处理。
2. 从「风格预设」选一个版式，也可以自己选择上下、左右或单幅。拖动主体调整位置，放大背景照片后可以重新取景。
3. 调整剪影色、圆点、方块和文字。开启「复古胶片」后可以分别调整强度和颗粒。
4. 点「导出作品」保存整张海报、单幅画面、透明主体、纯色剪影或黑白蒙版。默认 3∶4 版式可选 900 × 1200、1800 × 2400、2700 × 3600。

自动识别可能会漏掉头发、阴影或与背景接近的物体。点「修整选区」用画笔保留或擦除局部，红色表示保留区域。

如果已经在其他软件里完成抠图，点「手动抠图」，分别上传原图和透明 PNG，或上传黑白蒙版。保留原画布尺寸和位置能获得最准确的对齐。裁掉透明边距后，工具会尝试定位主体，请在预览里检查并微调。

## 自己部署

这是一个静态网站，无需构建、服务器端程序、账号密钥或在线抠图服务。建议使用近期版本的 Chrome 或 Edge。

1. 在 GitHub 上将此仓库 Fork 到自己的账号，或下载 ZIP 后解压，将全部文件和 `engine` 目录原样提交到你自己的公开仓库。确保 `index.html` 在 `main` 分支的根目录。
2. 在自己的仓库打开 **Settings → Pages**。在 **Build and deployment** 下选择 **Deploy from a branch**。
3. 选择 **main** 和 **/(root)**，点击 **Save**。部署完成后，在 Pages 页面点击 **Visit site**。
4. 项目站点的默认地址为 `https://你的用户名.github.io/你的仓库名/`。网站使用相对路径，修改仓库名不需要改代码。

也可以解压后保留文件夹结构，直接打开 `index.html` 离线使用。网站首次自动抠图时会加载同目录下的模型与运行库。网页不会自动保存编辑会话，刷新或更换照片前请先导出。

## 文件和素材

- `app.js`、`style.css` 和 `index.html` 负责编辑器、版式、滤镜和导出。
- `manual.js` 与 `align.js` 负责手动抠图和对齐。
- `enhance.js`、`matte.js` 和 `engine/` 负责本地识别和边缘细化，使用 U²-NetP、rembg 发布的模型和 ONNX Runtime Web。许可和来源见 [LICENSES.txt](./engine/LICENSES.txt)。
- `samples.js` 内含三张公开领域示例照片及预计算选区。示例为展示版式经过裁切、缩放或镜像延展。

示例照片来自 [NASA · STS-41-B](https://commons.wikimedia.org/wiki/File:STS-41-B_MMU.jpg)、[Neil Armstrong / NASA · Apollo 11](https://commons.wikimedia.org/wiki/File:AS11-40-5903_-_Buzz_Aldrin_by_Neil_Armstrong_%28centered_frame%29.jpg) 与 [Andrew M. Smith · Ski Jump Zugspitze](https://commons.wikimedia.org/wiki/File:MPOTY_2012_Ski_Jump_Zugspitze.jpg)。

版式灵感来自氧化还原工作室 typowow 的《把照片变成剪影》。本工具根据公开展示的效果独立实现。


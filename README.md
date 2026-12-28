# 麦诊 · 小麦叶片病害识别

使用手机拍照或在电脑上选择图片，检查叶片是否可能存在叶锈病、条锈病、白粉病或叶枯病。模型也会给出健康小麦和非小麦两个类别的评分。支持预览、取消、重新分析、查看六类评分和切换模型关注区域。可拖动分界线对照原图与关注图，键盘用户可用方向键移动滑杆。

## 使用与隐私

- 请选取清晰、完整的小麦叶片，使用 JPG、PNG 或 WebP。图片限制为 12 MB、2500 万像素，单边不超过 16384 像素。
- 点击「开始分析」后，浏览器首次加载 V6 和推理组件约需 49 MB，建议使用 Wi-Fi。后续加载取决于浏览器缓存。
- 识别在设备上执行。网站不上传照片、文件名或结果，不接入第三方分析服务。访问网站及下载资源会向静态托管方发起普通网络请求。
- 最高评分低于 60% 或有照片质量提示时，页面提示重新拍摄或复核。评分不是诊断保证，热力图不是病斑轮廓。请结合田间症状和当地植保意见判断。

## 模型与评估

V6 使用 EfficientNet-B2 和残差空间注意力。输入为 320 × 320 RGB，依次处理原图、水平翻转、垂直翻转和逆时针旋转 90° 的图像，取六类概率的平均值。热力图使用原图在空间注意力层之后的特征和对应类别梯度计算，位置与原 Python 版选取的卷积层不同。

以下数字来自原始 V6 离线评估，未在浏览器上重跑全部测试集。按同类近重复图片分组划分，随机种子为 42。

| 指标 | 结果 |
| --- | ---: |
| 最佳验证准确率（第 45 轮） | 97.12% |
| 全部测试图片准确率（296 / 311） | 95.18% |
| 仅小麦测试图片准确率（109 / 124） | 87.90% |
| 宏平均 F1 | 88.69% |
| 加权 F1 | 95.22% |

测试集中有 187 张非小麦图片。以上结果不能代表独立田间环境的识别准确率。浏览器的图片解码、色彩处理和浮点运算也可能造成评分差异。

## 数据来源

- [Wheat Disease Dataset Small · Kaggle](https://www.kaggle.com/datasets/yasserhessein/wheat-disease-dataset-small)
- [PlantVillage Dataset · Kaggle](https://www.kaggle.com/datasets/abdallahalidev/plantvillage-dataset)

仓库只提供数据来源链接，不包含数据集、训练记录或原始检查点。数据使用条件请查看各来源页面。浏览器所需的 `wheat-v6.onnx` 是可下载的完整推理模型。

## 预览与发布

使用支持 WebAssembly SIMD 和模块化 Web Worker 的现代浏览器。在本目录执行 `python3 -m http.server 8000 --bind 127.0.0.1` 即可通过浏览器访问本机 8000 端口预览。直接双击 HTML 可能无法加载模型。

GitHub Pages 发布源使用 `main` 分支的根目录。修改后检查差异，提交并推送到该分支即可更新。资源均使用相对路径，无需 Python 服务端、API 密钥或外部 CDN。若需回滚，撤销相应提交后重新推送。

- `index.html`、`field.css`、`field.js`、`app.js`：页面、放大镜、病害速查、图片预处理和可视化。
- `wheat.webp`：首屏麦田照片经调色、缩放并转为 WebP，来源 [Pexels #13576426](https://www.pexels.com/photo/13576426/)（[Pexels License](https://www.pexels.com/license/)）。`details.webp` 为程序绘制的病害示意图，不是训练或诊断样本。
- `inference.js`、`diseases.js`：浏览器推理、图像质量提示和说明文字。
- `vendor/`：ONNX Runtime Web 1.31.1 的 WebAssembly 组件及其 [MIT 许可](vendor/ORT-LICENSE.txt) 和 [第三方声明](vendor/ThirdPartyNotices.txt)。

模型 SHA-256：`d6273b2eec3089bdb006cb98eb38b6ec51ee5f1e7871453ca00848c3632cbd35`。

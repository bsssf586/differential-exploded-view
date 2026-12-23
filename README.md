# MECHANICA · 差速器总成交互式爆炸图

**在线体验（GitHub Pages）：<https://bsssf586.github.io/differential-exploded-view/>**

一个不需要构建、不依赖 CDN、不使用外部模型文件的纯 Three.js 机械交互网页。打开就是一套完整的**主减速器 + 对称锥齿轮差速器**：53 个独立 `THREE.Group` 零件按各自的拆装方向错峰散开，再次点击收回。

![差速器展开状态](docs/preview-exploded.png)

| 装配状态 | 点击主动小锥齿轮后的选中状态 |
| --- | --- |
| ![装配状态](docs/preview-assembled.png) | ![选中主动小锥齿轮](docs/preview-selected.png) |

<details>
<summary>查看 390 px 手机端布局截图</summary>
<img src="docs/preview-mobile.png" width="300" alt="390px 手机端展开状态截图">
</details>

## 功能亮点

- **53 个独立零件，53 个 `THREE.Group`，53 个互不相同的非零拆解方向。** 每个零件都有自己的装配原点、爆炸位移、起始进度与持续时间；爆炸不是整体平移，而是一层一层按装配关系散开。
- **一键展开 / 收回。** 点击「展开全部零件 / 收回全部零件」或按 `Space`，使用基于时间的进度与三次缓动；收起时每个零件精确回到原位。也可拖动 `0–100%` 进度滑杆停在任意中间状态。
- **SolidWorks 风工程动画。** 默认开启「演示运镜」：展开时镜头缓慢沿弧线绕行，并实时重算取景，保证 53 个零件全程不出画；收回时反向回到初始视角。可随时用鼠标 / 手指接管镜头。
- **悬停、选中、高亮与名称。** 悬停任意网格会出现跟随提示；点击 3D 零件、浮动标签或右侧零件索引，对应零件橙色高亮，并显示中文名、英文名、编号、类别、材料、说明与拆解方向。支持 `Esc` 或点击场景空白处清除选择。
- **完整视角操作。** 左键拖拽旋转、滚轮缩放、右键拖拽平移；`R` 重置视角。移动端为单指旋转、双指捏合缩放 / 平移，全部经真实触摸事件验证。
- **本地 Three.js r128。** `three.min.js` 与配套 `OrbitControls.js` 放在 `vendor/` 中，页面没有任何外部网络请求，也不使用外部字体、贴图或模型文件；直接双击 `index.html` 也能完整运行。
- **响应式。** 桌面为三栏工作台，平板 / 手机重排为「模型 → 控制 → 检视」的单列布局；390 px 宽度下无横向溢出，10 个主要部件标签自动避让且不被裁切。
- **无障碍与降级。** 支持键盘操作、可见焦点、`aria-live` 状态；当系统开启「减少动态效果」时取消运镜并缩短过渡。WebGL 不可用时会显示中文提示，而不是白屏。

## 零件清单（共 53 个 Group）

| 分类 | 数量 | 零件 |
| --- | ---: | --- |
| 箱体与附件 | 4 | 上箱盖、下箱体、检查盖、通气塞 |
| 主减速器 | 7 | 主动小锥齿轮、主动锥齿轮轴（输入轴）、从动大齿圈、主动轴前 / 后轴承、主动轴锁紧螺母、主动轴键 |
| 差速机构 | 12 | 差速器壳体、行星齿轮十字轴、左 / 右半轴齿轮、上 / 前 / 下 / 后 4 个行星齿轮、4 个球面垫片 |
| 轮边输出 · 左 | 11 | 左半轴（输出轴）、左半轴键、左差速器轴承、左端盖、左半轴外轴承、6 颗左输出法兰螺栓 |
| 轮边输出 · 右 | 11 | 右半轴（输出轴）、右半轴键、右差速器轴承、右端盖、右半轴外轴承、6 颗右输出法兰螺栓 |
| 紧固件 | 8 | 8 颗箱盖螺栓（各带垫圈与末端螺母） |
| **合计** | **53** | 含 8 个齿轮、6 个滚动轴承、2 个端盖、3 个键、20 颗螺栓 |

> 角传动比 2.5 : 1；齿轮参数、轮齿、花键、加强筋、倒角、滚动体、螺栓螺纹等全部由 Three.js 几何体组合建模。这是用于交互展示的工程示意模型，不是可用于制造的 CAD 图纸。

## 文件结构

```text
.
├── index.html                 # 页面结构、界面样式与无障碍标签
├── main.js                    # 全部 53 个零件的程序化建模、装配、爆炸、运镜、拾取与界面逻辑
├── favicon.svg                # 本地矢量图标
├── .nojekyll                  # 告诉 GitHub Pages 原样托管静态文件
├── README.md                  # 本说明
├── docs/
│   ├── preview-assembled.png  # README 预览：装配状态
│   ├── preview-exploded.png   # README 预览：展开状态
│   ├── preview-selected.png   # README 预览：选中零件并高亮
│   └── preview-mobile.png     # README 预览：390 px 手机展开状态
└── vendor/
    ├── three.min.js           # Three.js r128（MIT，固定版本，本地文件）
    ├── OrbitControls.js       # Three.js r128 配套 OrbitControls（MIT）
    └── LICENSE-three.txt      # Three.js MIT 许可证
```

**运行只需要：** `index.html`、`main.js`、`favicon.svg`、`vendor/`、`.nojekyll`。`docs/` 只供 README 展示，不参与运行。

## 本地运行

任选其一：

1. **直接打开**：在文件管理器中双击 `index.html`。已用 `file://` 直接访问验证，可加载 53 个零件、正常展开 / 收回。
2. **本地静态服务器（可选）**：

   ```powershell
   cd differential-exploded
   python -m http.server 8080
   # 浏览器访问 http://localhost:8080/
   ```

无需 `npm install`、无需构建、无需联网。`main.js` 用普通 `<script src>` 引入，不使用 ES Module，因此不会遇到 `file://` 的模块跨域限制。

## 操作一览

| 操作 | 桌面端 | 移动端 |
| --- | --- | --- |
| 展开 / 收回 | 点击主按钮，或按 `Space` | 点击主按钮 |
| 停在中间状态 | 拖动进度滑杆 | 拖动进度滑杆 |
| 旋转视角 | 左键拖拽 | 单指拖拽 |
| 缩放 / 平移 | 滚轮 / 右键拖拽 | 双指捏合 / 双指拖动 |
| 高亮并查看名称 | 悬停或点击零件；也可点击浮动标签、右侧零件索引 | 点击零件、浮动标签或零件索引 |
| 显示 / 隐藏 10 个主要标签 | 「显示名称标签」开关 | 控制面板中同名开关 |
| 自动旋转 | 「自动旋转视角」开关 | 控制面板中同名开关 |
| 演示运镜 | 「演示运镜」开关（默认开启） | 控制面板中同名开关 |
| 重置视角 | `R` 或「重置视角」按钮 | 「重置视角」按钮 |
| 清除选择 | `Esc` | 点击场景空白处或重新选择 |

## 实现说明

- **全部用代码建模。** 使用 `THREE.Group` 组合 `BoxGeometry`、`CylinderGeometry`、`TorusGeometry`、`LatheGeometry`、`ExtrudeGeometry`、`Shape`、`BufferGeometry` 等生成箱体、齿轮、轴、轴承内外圈与滚珠、键、螺栓、花键与倒角等；没有任何 `.glb`、`.obj`、`.gltf` 或外部纹理。
- **独立零件数据模型。** 每个零件在 `registerPart({ id, name, en, category, group, home, offset, ... })` 中登记，保存自己的装配原点、拆解向量与时间线。`applyExplosion` 为每个 Group 计算各自的缓动进度，写入 `position = home + offset × eased(progress)`；因此滑杆停在哪一帧，每个零件都处于自己的真实拆解路径上。
- **错峰时间线。** 每个零件有独立的 `start` 与 `duration`（均在总进度 `0–1` 内），同一总进度下不同零件的完成度不同。滑杆在 50% 时，53 个零件并不是同一个比例。
- **相机自适应取景。** 启动时按每个零件的世界包围盒采样，用投影反馈迭代计算相机半径；展开与运镜过程中每帧基于**当前**零件位置和**当前**视角重算取景，避免慢设备上相机滞后导致轴端被裁切。用户拖拽后切换到手动镜头，「重置视角」回到当前状态的主视角。
- **拾取与高亮。** `THREE.Raycaster` 将命中网格映射回所属零件；悬停和选中通过材质自发光 / 颜色与金属度权重高亮，侧栏、标签、目录三者共享同一份选中状态。
- **纯本地依赖。** Three.js 固定为 **r128**，许可文本保留在 `vendor/LICENSE-three.txt`。页面不使用 CDN、不加载网络字体、不在运行时下载任何资源。

## 验证记录

本地 Chromium（157）中通过自动化验收：

- **桌面端 40 项全部通过（1440×900）：** 53 / 53 个独立 Group、53 / 53 个唯一非零位移、真实按钮点击后的单调缓动展开与收回、动画全程不裁切、最终位置误差 ≤ 0.003、滑杆 50% 时 29 个不同零件完成度、悬停 / 点击拾取、标签 / 零件索引 / 检视卡联动、左键旋转 / 滚轮缩放 / 右键平移 / 重置视角、无外部请求、无控制台错误。
- **移动端 + 直开文件 23 项全部通过：** 390×844 下无横向溢出、10 个标签全部在画布内且零重叠、真实触摸点击展开 / 收回、点标签选中、单指旋转、双指捏合缩放、重置视角；`file://` 直接打开可完整展开且无报错。

测试脚本仅用于本地验收，未包含在发布目录中。再次验收可在本地启动静态服务器后使用 Playwright / Chrome DevTools 检查。

## 免费部署到 GitHub Pages（无需服务器和域名）

> 当前线上版本已按以下配置部署，链接：<https://bsssf586.github.io/differential-exploded-view/>。若你要在自己的账号下重新部署，按下面步骤即可。

### 1. 创建 Public 仓库

1. 登录 GitHub，点击右上角 **+ → New repository**。
2. **Repository name** 填 `differential-exploded-view`（可换任意英文名，链接会随之变化）。
3. 可见性选择 **Public** —— GitHub Pages 免费版要求仓库公开（或使用支持的账户计划；免费个人账户请保持 Public）。
4. 不要勾选「Add a README file」「Add .gitignore」「Choose a license」，保持空仓库，点击 **Create repository**。
5. 仓库必须包含根目录的 `index.html` 和 `.nojekyll`，且 `main.js`、`vendor/` 使用相对路径。

### 2. 把文件推到 `main` 分支

在本目录（`differential-exploded/`）打开终端：

```powershell
git init -b main
git add .
git commit -m "Add interactive Three.js differential exploded view"
git remote add origin https://github.com/你的用户名/differential-exploded-view.git
git push -u origin main
```

如果第一次使用 Git，先配置提交身份：

```powershell
git config user.name "你的名字"
git config user.email "你的GitHub邮箱或 noreply 地址"
```

也可以直接在 GitHub 仓库页面 **Add file → Upload files** 上传整个目录内容，但要注意保持 `index.html` 在根目录、`vendor/` 文件夹结构不变。

### 3. 开启 GitHub Pages

1. 打开该仓库的 **Settings → Pages**。
2. **Build and deployment → Source** 选择 **Deploy from a branch**。
3. **Branch** 选择 `main`，文件夹选择 `/ (root)`，点击 **Save**。
4. 等待 1–3 分钟，Pages 面板顶部显示 *Your site is live at …*；仓库的 **Actions** 里能看到 `pages build and deployment` 工作流成功。
5. 如页面暂时 404，先等构建完成；浏览器强制刷新（`Ctrl+F5`）即可。

### 4. 你的公开链接

```text
https://你的用户名.github.io/differential-exploded-view/
```

本页面当前的公开链接是：

**<https://bsssf586.github.io/differential-exploded-view/>**

不需要购买服务器或域名。GitHub 免费提供 `用户名.github.io` 子域名与 HTTPS。

### 常见问题

- **404 / 仍显示旧内容？** 确认仓库是 Public、Pages 源分支为 `main`、目录为 `/ (root)`，且根目录有 `index.html`；再等 1–2 分钟或按 `Ctrl+F5` 强制刷新。
- **页面空白？** 确认 `vendor/three.min.js`、`vendor/OrbitControls.js`、`main.js` 均已上传且路径大小写一致；打开浏览器控制台检查是否有脚本 404。
- **更新后要做什么？** 直接 `git add . && git commit -m "Update" && git push`，Pages 会自动重新构建，无需再次开启 Pages。
- **能断网打开吗？** 一旦文件在本地（仓库或 ZIP 下载），断开网络后双击 `index.html` 仍可运行，因为 Three.js 和全部代码都在本地。
- **为什么不用 CDN？** 本地固定版本避免 CDN 抽风或被墙时的白屏，也确保离线可用。

## 致谢

- [Three.js](https://threejs.org/) r128 及配套 OrbitControls，MIT License；许可文本见 `vendor/LICENSE-three.txt`。
- 界面与建模代码为本项目原创，参考了 SolidWorks 风格机械爆炸动画的镜头语言。

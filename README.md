<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Composer Predict，为 DeepSeek Harness 预测下一条消息，按 Tab 填入草稿">
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Silicon-Based-Latent-Space/dsh-composer-predict/releases/latest">下载最新版</a> ·
  <a href="#功能预览">功能预览</a> ·
  <a href="#安装">安装</a>
</p>

**Composer Predict** 是 DeepSeek Harness（DSH）的输入预测插件。助手回复后，建议以浅色文字出现在空输入框，按 **Tab** 即可填成可编辑草稿，由你决定何时发送。

## 功能预览

<p align="center">
  <a href="./assets/readme/composer-preview.webp"><img src="./assets/readme/composer-preview.webp" width="100%" alt="DSH 界面中的四个步骤：预测出现、打字时隐藏、删空草稿后恢复同一条预测、按 Tab 将其填入草稿"></a>
</p>

自己打字时，预测会暂时隐藏。删空草稿后，**原来的建议会回来，无需再次请求模型**。

<p align="center"><sub>DSH 界面截图，使用本地演示模型。点击可查看原图。</sub></p>

## 安装

1. 通过上方的下载链接获取 `.tgz` 安装包。
2. 打开 DSH 的 **插件 → 添加插件**，填入安装包的完整路径。升级时先卸载旧版。
3. 启用 **输入预测**，重启 DSH。在空草稿下完成一轮新对话即可看到建议。

## 为预测单独选择模型

打开 **设置 → 通用 → 输入预测使用的模型**，按供应商筛选或搜索模型，选一个低成本模型即可。主对话的模型保持不变。选择 **跟随当前模型** 可恢复默认行为。无需安装硅基合集。

每次预测会将近期用户和助手的对话文本发送给所选模型，额外消耗一次调用。指定模型调用失败时跳过本次预测，不会自动改用主对话模型。预测优先使用低思考档，保留更轻的默认档位。支持区分访问者身份的 Host 仅向所有者提供预测。

开关和模型选择保存在浏览器本地，与硅基版输入预测共用。两版同时启用时，由硅基版接管，请在 **DSH 硅基配置 → 通用 → 输入预测** 中设置。停用硅基版输入预测插件后，独立版自动恢复。其他硅基插件不影响独立版。

## 开发

使用 Node.js 22+ 运行 `npm ci`。修改 `src/` 后执行 `npm run build` 生成 `client.js`，再运行 `npm run check`。执行 `npm run pack:plugin` 可将安装包生成到 `dist/`。模型选择器改编自[硅基合集](./NOTICE.txt)。

<p align="center"><a href="./LICENSE">MIT 许可证</a></p>

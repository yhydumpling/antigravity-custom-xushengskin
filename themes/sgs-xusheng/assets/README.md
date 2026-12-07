# `sgs-xusheng` 主题素材说明

为遵守第三方版权规范，公开 Git 仓库不包含游戏原版动皮视频与语音文件。请将你本地准备好的素材通过根目录脚本一键生成到此目录：

```bash
node scripts/build-sgs-assets.mjs \
  --xusheng "<界徐盛-破军杀将动皮视频.mp4>" \
  --wushuang "<无双万军取首绿幕视频.mp4>" \
  --voice "<破军杀将语音视频或音频.mp4>"
```

脚本会自动完成：
1. 从高帧率动皮视频裁剪 **出场 + 特殊跃空重劈** 并对落焰做 60fps 慢动作延展 → `sgs_xusheng.webm`
2. 对「无双 · 万军取首」绿幕视频自动擦除左上角水印并抠像为透明通道 VP9 Alpha → `sgs_wushuang.webm` 与 `sgs_wushuang.wav`
3. 精确提取并踩点对齐角色语音 → `sgs_voice_xusheng.wav`

完成后，将根目录 `config.json` 中的 `"theme"` 改为 `"sgs-xusheng"` 即可生效。

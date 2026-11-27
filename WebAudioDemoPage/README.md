# Web Audio 合成器演示

## 文件职责

- `synth.mjs`：可独立移植的合成器核心，无 DOM、样式或第三方依赖。
- `index.html`：演示页的样式与语义化界面。
- `main.mjs`：演示数据、表单绑定、按钮交互和 Canvas 可视化。
- `synth.test.mjs`：使用模拟 AudioContext 的核心单元测试，不参与页面运行。

移植时只需复制 `synth.mjs`，以 ES Module 方式导入：

```js
import { WebAudioSynth } from "./synth.mjs";

const synth = new WebAudioSynth();
const sounds = [
  { id: "lead", waveform: "sine", frequency: 440, volume: 0.3 },
  { id: "bass", waveform: "triangle", frequency: 110, volume: 0.2 },
];

// 应在点击、按键等用户交互中调用，以满足浏览器自动播放策略。
await synth.setPlaying(true, sounds);

synth.updateVoice({ ...sounds[0], frequency: 880, waveform: "square" });
synth.stopVoice("lead");
await synth.setPlaying(false);

// 按住试听的实现：按下时启动，松开时停止。
await synth.startBeep(sounds);
synth.stopBeep();
```

`id` 在同一合成器实例中必须唯一。`waveform` 支持 `sine`、`square`、`triangle`、`sawtooth`；频率范围为 20–20000 Hz，音量范围为 0–1。

## 核心接口

| 接口 | 用途 |
| --- | --- |
| `ensureContext()` | 按需创建 AudioContext 和音频节点图 |
| `setPlaying(playing, sounds)` | 启动所选持续声部，或停止全部持续声部 |
| `startVoice(sound)` / `stopVoice(id)` | 在已创建的上下文中单独启停声部 |
| `updateVoice(sound)` | 实时更新正在播放声部的波形、频率和音量 |
| `startBeep(sounds)` / `stopBeep()` | 启停独立于持续声部的试听声部 |
| `setMasterVolume(volume)` | 设置主音量 |
| `getTimeDomainData(buffer)` | 读取示波器时域数据；尚未初始化时返回 `false` |
| `dispose()` | 释放声部和音频图；仅默认关闭实例自己创建的 AudioContext |

`setPlaying(true, sounds)` 和 `startBeep(sounds)` 返回布尔值，表示这次异步启动是否仍然有效。若在 `resume()` 完成前已调用对应停止方法，则返回 `false`，不会延迟发声。

需要与其他功能共享 AudioContext 时，可注入外部实例：

```js
const context = new AudioContext();
const synth = new WebAudioSynth({ context, masterVolume: 0.7 });

// 断开本组件的节点，但不关闭外部 context。
await synth.dispose();
```

也可通过 `new WebAudioSynth({ AudioContext: CustomAudioContext })` 注入构造器，便于测试或适配特定运行环境。

## 运行演示与测试

ES Module 需要通过 HTTP 加载，不能直接双击 `index.html`：

```sh
python -m http.server 8000
# 打开 http://localhost:8000/WebAudioDemoPage/
```

核心测试使用 Node.js 内置测试器，无需安装依赖：

```sh
node --test WebAudioDemoPage/synth.test.mjs
```

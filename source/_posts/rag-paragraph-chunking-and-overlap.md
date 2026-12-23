---
title: RAG 中的文本分块与重叠机制是如何实现的？跟着 Python 代码走一遍
date: 2026-12-23 21:31:04
categories:
  - 学习思考
tags:
  - RAG
  - Python
  - 文本分块
  - Chunking
  - Overlap
  - 知识库
  - 大模型
description: RAG 中的 Chunk Size 和 Overlap 到底是如何起作用的？本文延续上一篇 Markdown
  段落切分的水果案例，通过逐轮模拟 Python 代码的执行过程，观察段落如何被组合成文本块、重叠内容如何被保留，以及为什么分块失败后索引不能立即向后移动。
---

上一篇笔记中，我们通过 `_split_paragraphs_with_headings()` 函数，将一篇 Markdown 文档切分成了多个带有标题路径的自然段。

那么接下来，这些自然段就可以直接拿去做向量化了吗？

假设一篇文档中有很多很短的段落：

```text
苹果很脆。

香蕉非常甜。

酸酸的。
```

如果每个自然段都单独作为一个文本块，那么每个文本块携带的信息可能过少。

另一方面，如果直接将整篇文档作为一个文本块，又可能包含太多无关的信息，甚至超过 Embedding 模型的输入长度限制。

因此，在完成自然段切分之后，还需要进一步进行文本分块，也就是我们经常在 RAG 中看到的 Chunking。

这篇笔记主要记录一下 `_chunk_paragraphs()` 函数的执行逻辑，以及我在阅读这段代码时对 Overlap 重叠机制的理解。

---

## 一、先理解 Paragraph 和 Chunk 的区别

在阅读代码之前，先区分两个概念。

| 概念 | 含义 |
| --- | --- |
| Paragraph | 自然段，按照文档本身的结构切分 |
| Chunk | 文本块，按照一定的长度和组合规则生成的处理单元 |

一个 Chunk 可以包含多个 Paragraph。

```text
              Markdown 原始文档
                      │
                      ↓
     _split_paragraphs_with_headings()
                      │
                      ↓
          ┌────┬────┬────┬────┐
          │ P1 │ P2 │ P3 │ P4 │
          └────┴────┴────┴────┘
                      │
                      ↓
             _chunk_paragraphs()
                      │
                      ↓
          ┌────────┐  ┌────────┐
          │ P1  P2 │  │ P2  P3 │  ...
          └────────┘  └────────┘
            Chunk 1     Chunk 2
                      │
                      ↓
                Embedding 向量化
```

这里可能已经有人发现了一个问题。

为什么 `P2` 同时出现在了 Chunk 1 和 Chunk 2 中？

这就是文本分块中的 **Overlap（重叠）机制**。

后面我们通过代码一步一步来看它是如何实现的。

---

## 二、先看 P1、P2 到底长什么样

继续沿用上一篇笔记中的水果案例。

假设现在有这样一篇 Markdown 文档。

```markdown
爱吃水果

# 水果
## 苹果
苹果很脆

## 香蕉
香蕉非常甜

## 橘子
酸酸的
```

经过上一个函数 `_split_paragraphs_with_headings()` 处理之后，传递给 `_chunk_paragraphs()` 的 `paragraphs` 列表如下。

这里沿用上一篇原始版本的位置计算方式，方便对照代码。

```python
paragraphs = [
    # P1
    {
        "content": "爱吃水果",
        "heading_path": None,
        "start": 1,
        "end": 5
    },

    # P2
    {
        "content": "苹果很脆",
        "heading_path": "水果 > 苹果",
        "start": 18,
        "end": 22
    },

    # P3
    {
        "content": "香蕉非常甜",
        "heading_path": "水果 > 香蕉",
        "start": 30,
        "end": 35
    },

    # P4
    {
        "content": "酸酸的",
        "heading_path": "水果 > 橘子",
        "start": 43,
        "end": 46
    }
]
```

为了方便后面的分析，我们将这些段落分别简写为 P1、P2、P3、P4。

| 段落 | 列表下标 | content | heading_path | 字数 |
| --- | --- | --- | --- | --- |
| P1 | 0 | 爱吃水果 | None | 4 |
| P2 | 1 | 苹果很脆 | 水果 > 苹果 | 4 |
| P3 | 2 | 香蕉非常甜 | 水果 > 香蕉 | 5 |
| P4 | 3 | 酸酸的 | 水果 > 橘子 | 3 |

这里一定要记住一个细节。

**P1、P2、P3、P4 每一个都是完整的字典。**

因此：

```python
paragraphs[1]
```

得到的是：

```python
{
    "content": "苹果很脆",
    "heading_path": "水果 > 苹果",
    "start": 18,
    "end": 22
}
```

继续访问：

```python
paragraphs[1]["content"]
```

才会得到：

```python
"苹果很脆"
```

这个区别对于后面理解 `cur[0]["start"]` 和 `cur[-1]["end"]` 非常重要。

### 顺便说一下 start 和 end

上一篇原始代码中，由于对换行符的近似处理，字符位置存在一定的偏移。

如果使用上一篇最后改进后的版本，按照 Python 左闭右开的切片规则，实际位置如下。

| 正文 | 原始代码计算的位置 | 精确位置 |
| --- | --- | --- |
| 爱吃水果 | `[1, 5)` | `[0, 4)` |
| 苹果很脆 | `[18, 22)` | `[17, 21)` |
| 香蕉非常甜 | `[30, 35)` | `[29, 34)` |
| 酸酸的 | `[43, 46)` | `[42, 45)` |

对于当前的分块函数来说，这些位置信息已经由上一个函数计算好了。

分块函数只需要读取并传递这些字段。

---

## 三、理解两个核心参数

在 RAG 文本分块中，我们经常会看到两个参数。

```python
chunk_tokens = 10
overlap_tokens = 4
```

为了方便手动计算，本文暂时假设：

```text
1 个汉字 = 1 个 Token
```

实际项目中的 Token 数量由具体的分词器决定。这里也暂时忽略段落之间换行符的 Token 开销，只统计各段正文的估算长度。

### 3.1 chunk_tokens

表示当前文本块的目标容量。

```python
chunk_tokens = 10
```

可以把它理解成一个最多能装 10 个字的箱子。

```text
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│  │  │  │  │  │  │  │  │  │  │
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘
               容量 10
```

每读取一个自然段，就尝试将整个段落放进去。

如果放得下，就继续装。

如果放不下，就先将当前箱子保存起来，再准备下一个箱子。

### 3.2 overlap_tokens

表示相邻文本块之间允许保留的重叠内容上限。

```python
overlap_tokens = 4
```

假设上一个箱子装了：

```text
┌────────────┬────────────┐
│  爱吃水果  │  苹果很脆  │
└────────────┴────────────┘
```

那么在准备下一个箱子时，可以将上一个箱子尾部的「苹果很脆」保留下来。

```text
Chunk 1

┌────────────┬────────────┐
│  爱吃水果  │  苹果很脆  │
└────────────┴────────────┘
                    │
                    │ 保留尾部内容
                    ↓
             ┌────────────┬──────────────┐
             │  苹果很脆  │  香蕉非常甜  │
             └────────────┴──────────────┘

                         Chunk 2
```

这样，相邻两个文本块之间就存在了一部分共同的上下文。

---

## 四、先认识代码中的核心变量

进入循环之前，先看看需要维护哪些变量。

```python
chunks = []

cur = []
cur_tokens = 0

i = 0
```

| 变量 | 含义 |
| --- | --- |
| `paragraphs` | 上一个函数切分好的所有自然段 |
| `chunks` | 已经生成的文本块列表 |
| `cur` | 当前正在组装的文本块，内部存放段落字典 |
| `cur_tokens` | 当前文本块中已经使用的 Token 数量 |
| `i` | 当前准备处理的段落下标 |
| `p` | 当前准备放入的段落字典 |
| `p_tokens` | 当前段落的 Token 数量 |
| `kept` | 准备保留到下一个文本块的重叠段落 |
| `kept_tokens` | 已保留的重叠 Token 数量 |

其中最需要关注的是这三个变量：

```python
cur
cur_tokens
i
```

可以分别理解成：

```text
cur          → 当前箱子里面装了什么？

cur_tokens   → 当前箱子已经占用了多少容量？

i            → 现在轮到哪一段准备装箱？
```

---

## 五、整个 while 循环在干什么？

先将核心逻辑简化一下。

```python
while i < len(paragraphs):

    p = paragraphs[i]

    p_tokens = _approx_token_len(p["content"])

    if cur_tokens + p_tokens <= chunk_tokens:

        cur.append(p)
        cur_tokens += p_tokens

        i += 1

    else:

        # 1. 将当前文本块保存到 chunks

        # 2. 从当前文本块尾部提取重叠段落

        # 3. 使用重叠段落初始化下一个文本块
```

这里先忽略单个超长段落以及重叠内容过多的边界处理，后面再展开。

整个循环主要有两条执行路径。

```text
              读取 paragraphs[i]
                       │
                       ↓
              当前箱子装得下吗？
                       │
              ┌────────┴────────┐
              ↓                 ↓
             可以              不可以
              │                 │
              ↓                 ↓
          加入当前段落       保存当前 Chunk
              │                 │
              ↓                 ↓
          更新容量           提取重叠内容
              │                 │
              ↓                 ↓
            i += 1          初始化新 Chunk
              │                 │
              │              i 保持不变
              │                 │
              └────────┬────────┘
                       ↓
                   下一轮循环
```

接下来我们直接代入具体数据。

---

## 六、跟着 while 循环逐轮执行

当前参数为：

```python
chunk_tokens = 10
overlap_tokens = 4
```

输入的四个段落：

```text
P1    爱吃水果      4
P2    苹果很脆      4
P3    香蕉非常甜    5
P4    酸酸的        3
```

初始化：

```python
chunks = []
cur = []
cur_tokens = 0
i = 0
```

### 第 1 轮：尝试放入 P1

```python
i = 0

p = paragraphs[0]

p_tokens = 4
```

判断当前箱子的容量：

```python
cur_tokens + p_tokens <= chunk_tokens

0 + 4 <= 10

# True
```

可以放进去。

```python
cur.append(p)
cur_tokens += p_tokens
i += 1
```

此时：

```python
cur = [P1]
cur_tokens = 4
i = 1
chunks = []
```

当前容量：

```text
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│爱│吃│水│果│  │  │  │  │  │  │
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘

已使用 4 / 10
```

### 第 2 轮：尝试放入 P2

```python
i = 1

p = paragraphs[1]

p_tokens = 4
```

判断：

```python
4 + 4 <= 10

# True
```

继续放进去。

```python
cur.append(p)
cur_tokens += p_tokens
i += 1
```

此时：

```python
cur = [P1, P2]
cur_tokens = 8
i = 2
chunks = []
```

当前容量：

```text
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│爱│吃│水│果│苹│果│很│脆│  │  │
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘
└────P1────┘└────P2────┘

已使用 8 / 10
```

如果将 `cur` 完整地展开，它实际上长这样：

```python
cur = [
    {
        "content": "爱吃水果",
        "heading_path": None,
        "start": 1,
        "end": 5
    },
    {
        "content": "苹果很脆",
        "heading_path": "水果 > 苹果",
        "start": 18,
        "end": 22
    }
]
```

此时：

```python
cur[0]    # P1
cur[1]    # P2
cur[-1]   # P2
```

先记住这个状态，接下来的代码都会用到它。

---

## 七、第 3 轮：当箱子装不下时，究竟发生了什么？

这一轮是整个函数中最值得仔细分析的地方。

现在：

```python
i = 2
```

需要处理的段落为：

```python
p = {
    "content": "香蕉非常甜",
    "heading_path": "水果 > 香蕉",
    "start": 30,
    "end": 35
}
```

它的长度为：

```python
p_tokens = 5
```

当前箱子已经装了 8 个字。

```python
8 + 5 <= 10

# False
```

如果继续放入，容量将达到 13，超过了设定的上限。

于是程序进入 `else` 分支。

这个分支可以拆成三个部分来理解。

### 7.1 将当前 cur 封装成第一个 Chunk

首先执行：

```python
content = "\n\n".join(
    x["content"] for x in cur
)
```

这里使用了 Python 的生成器表达式。

将它展开，其实就相当于：

```python
contents = []

for x in cur:
    contents.append(x["content"])

content = "\n\n".join(contents)
```

当前：

```python
contents = [
    "爱吃水果",
    "苹果很脆"
]
```

通过两个换行符进行拼接。

```python
content = "爱吃水果\n\n苹果很脆"
```

显示出来就是：

```text
爱吃水果

苹果很脆
```

接下来获取当前文本块的起始位置和结束位置。

```python
start = cur[0]["start"]
end = cur[-1]["end"]
```

刚才说过，`cur` 中存放的是完整的段落字典。

所以：

```python
cur[0]["start"]

# 1
```

```python
cur[-1]["end"]

# 22
```

为什么起始位置取第一段，结束位置取最后一段？

因为当前 Chunk 是由多个连续段落组合而成的。

```text
原文位置

1          5             18          22
↓          ↓              ↓           ↓
┌──────────┐              ┌───────────┐
│ 爱吃水果 │   标题等内容 │ 苹果很脆  │
└──────────┘              └───────────┘
└─────────────────────────────────────┘
            Chunk 1 的位置范围
```

整个 Chunk 在原文中跨越的范围，就是第一段的起点到最后一段的终点。

这里记录的是原文中的覆盖范围。由于中间可能存在标题、空行等被过滤掉的内容，即使使用精确位置，`text[start:end]` 也可能和重新拼接后的 `content` 不完全相同。

### 7.2 heading_path 是如何选出来的？

接下来是这样一行代码：

```python
heading_path = next(
    (
        x["heading_path"]
        for x in reversed(cur)
        if x.get("heading_path")
    ),
    None
)
```

刚开始看这行代码时，很容易被里面嵌套的几个操作绕晕。

我们将它拆开来看。

#### 第一步：reversed(cur)

```python
reversed(cur)
```

表示从后往前遍历当前列表。

原来的顺序：

```text
P1 → P2
```

倒过来之后：

```text
P2 → P1
```

#### 第二步：if x.get("heading_path")

筛选出具有有效标题路径的段落。

```python
P2["heading_path"]

# "水果 > 苹果"
```

```python
P1["heading_path"]

# None
```

#### 第三步：next()

`next()` 会获取第一个符合条件的结果。

如果始终没有符合条件的结果，就返回默认值 `None`。

将整段代码改写成普通的 `for` 循环，就很容易理解了。

```python
heading_path = None

for x in reversed(cur):

    if x.get("heading_path"):
        heading_path = x["heading_path"]
        break
```

因此最终得到：

```python
heading_path = "水果 > 苹果"
```

也就是说，这段代码选择了当前 Chunk 中最后一个具有有效标题路径的段落，将它的标题路径作为整个 Chunk 的标题路径。

### 7.3 保存第一个 Chunk

最后执行：

```python
chunks.append({
    "content": content,
    "start": start,
    "end": end,
    "heading_path": heading_path,
})
```

此时 `chunks` 终于有了第一条数据。

```python
chunks = [
    {
        "content": "爱吃水果\n\n苹果很脆",
        "start": 1,
        "end": 22,
        "heading_path": "水果 > 苹果"
    }
]
```

第一个箱子到这里就封装完成了。

但是，`else` 分支还没有结束。

接下来才是真正实现 Overlap 的地方。

---

## 八、Overlap 到底是如何实现的？

假设此时直接执行：

```python
cur = []
cur_tokens = 0
```

那么下一个 Chunk 就会从「香蕉非常甜」开始。

```text
Chunk 1              Chunk 2

爱吃水果              香蕉非常甜
苹果很脆              酸酸的
```

两个 Chunk 之间没有任何重复内容。

为了让前后文本块共享一部分上下文，代码会尝试从上一个 Chunk 的尾部保留一些完整的段落。

```python
kept = []
kept_tokens = 0

for x in reversed(cur):

    t = _approx_token_len(x["content"]) or 1

    if kept_tokens + t > overlap_tokens:
        break

    kept.append(x)
    kept_tokens += t

cur = list(reversed(kept))
cur_tokens = kept_tokens
```

我们继续代入刚才的数据。

```python
cur = [P1, P2]

overlap_tokens = 4
```

### 8.1 为什么要倒着遍历？

```python
for x in reversed(cur):
```

因为我们希望保留上一个 Chunk 最靠近结尾的内容。

```text
原来的遍历方向

P1 ─────────→ P2

提取重叠时的遍历方向

P1 ←───────── P2
```

越靠近尾部的段落，距离下一段即将加入的正文越近。

因此，从后往前挑选。

### 8.2 第一次循环：尝试保留 P2

当前：

```python
x = P2

x["content"] = "苹果很脆"

t = 4
```

判断是否超过重叠容量。

```python
kept_tokens + t > overlap_tokens

0 + 4 > 4

# False
```

正好等于上限，可以保留。

```python
kept.append(x)
kept_tokens += t
```

此时：

```python
kept = [P2]
kept_tokens = 4
```

### 8.3 第二次循环：尝试保留 P1

当前：

```python
x = P1

x["content"] = "爱吃水果"

t = 4
```

再次判断：

```python
4 + 4 > 4

# True
```

超过了重叠容量。

因此执行：

```python
break
```

结束当前的重叠提取循环。

最终：

```python
kept = [P2]
kept_tokens = 4
```

整个过程如下：

```text
          上一个 Chunk

┌────────────┬────────────┐
│  爱吃水果  │  苹果很脆  │
│   4 Token  │   4 Token  │
└────────────┴────────────┘
      ×              ✓
    不保留          保留
                     │
                     ↓
              ┌────────────┐
              │  苹果很脆  │
              └────────────┘
               新 Chunk 开头
```

### 8.4 为什么最后还要再 reversed 一次？

```python
cur = list(reversed(kept))
```

在当前例子中，只保留了一个段落，反转前后看起来没有任何变化。

假设另外一个例子中：

```python
cur = [P1, P2, P3, P4]
```

经过倒序遍历之后，成功保留了最后两个段落。

```python
kept = [P4, P3]
```

由于挑选的时候是从后往前挑的，里面的段落顺序已经反过来了。

因此需要再次反转。

```python
cur = list(reversed(kept))

# [P3, P4]
```

这样才能恢复原文的阅读顺序。

所以两次 `reversed()` 各自承担了不同的任务。

| 操作 | 作用 |
| --- | --- |
| `reversed(cur)` | 从尾部开始挑选重叠段落 |
| `reversed(kept)` | 将选中的段落恢复为原文顺序 |

到这里，新箱子已经准备好了。

```python
cur = [P2]
cur_tokens = 4
```

---

## 九、为什么执行完 else 之后，i 依然等于 2？

这是我在阅读这段代码时，觉得非常值得单独拿出来理解的一个细节。

回顾一下整个循环结构。

```python
while i < len(paragraphs):

    if 可以放进去:

        cur.append(p)
        cur_tokens += p_tokens

        i += 1

    else:

        保存当前分块()

        构建重叠内容()

        初始化下一个分块()
```

可以发现：

```python
i += 1
```

只出现在 `if` 分支中。

刚才我们执行了一大堆操作：

- 拼接正文。
- 获取起始位置。
- 获取结束位置。
- 获取标题路径。
- 保存第一个 Chunk。
- 提取重叠段落。
- 初始化新的 Chunk。

但是整个过程中，P3「香蕉非常甜」始终没有被放入任何一个箱子。

因此，当前的 `i` 必须继续停留在 2。

```python
i = 2
```

假如这个时候也执行了：

```python
i += 1
```

那么下一轮循环就会直接处理 P4。

P3 将被永久跳过。

```text
正确的执行过程

P1 → P2 → P3 装不下
             │
             ↓
          保存旧箱子
             │
             ↓
          准备新箱子
             │
             ↓
          再次尝试 P3 → P4
```

这也是这里使用 `while` 循环非常方便的一个原因。

我们可以自己决定什么时候推进索引，什么时候继续处理当前元素。

> i 表示下一个等待处理的段落下标。
>
> 只有当前段落被成功接收之后，才应该执行 i += 1。

---

## 十、第 4 轮：再次尝试放入 P3

现在进入下一轮 `while` 循环。

注意，此时仍然是：

```python
i = 2
```

不过当前箱子的状态已经发生了变化。

```python
cur = [P2]

cur_tokens = 4
```

等待放入的段落依旧为：

```python
p = P3

p_tokens = 5
```

重新判断：

```python
4 + 5 <= 10

# True
```

这一次终于可以放进去了。

```python
cur.append(p)
cur_tokens += p_tokens
i += 1
```

此时：

```python
cur = [P2, P3]
cur_tokens = 9
i = 3
```

当前容量：

```text
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│苹│果│很│脆│香│蕉│非│常│甜│  │
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘
└────P2────┘└──────P3─────┘
    ↑
  重叠内容

已使用 9 / 10
```

此时，第一个 Chunk 和正在构建的第二个 Chunk 分别为：

```text
Chunk 1 = [P1, P2]

Chunk 2 = [P2, P3]
```

P2 同时出现在了两个文本块中。

这就是代码实现的 Overlap。

---

## 十一、第 5 轮：为什么这一次没有产生重叠？

现在轮到最后一个段落。

```python
i = 3

p = P4

p_tokens = 3
```

当前箱子已经使用了 9 个 Token。

```python
9 + 3 <= 10

# False
```

再次进入 `else` 分支。

首先保存第二个 Chunk。

```python
{
    "content": "苹果很脆\n\n香蕉非常甜",
    "start": 18,
    "end": 35,
    "heading_path": "水果 > 香蕉"
}
```

接下来尝试提取重叠内容。

```python
cur = [P2, P3]

kept = []
kept_tokens = 0
```

从后往前遍历，第一个遇到的是 P3。

```python
x["content"] = "香蕉非常甜"

t = 5
```

判断：

```python
0 + 5 > 4

# True
```

超过了重叠容量，直接执行：

```python
break
```

因此：

```python
kept = []
kept_tokens = 0
```

最终：

```python
cur = []
cur_tokens = 0
```

这里有两个非常值得注意的细节。

### 11.1 为什么不截取「蕉非常甜」这四个字？

因为当前代码以完整的自然段作为重叠单位。

```python
kept.append(x)
```

这里追加的是整个段落字典。

「香蕉非常甜」有 5 个字，超过了重叠上限，因此整个段落都无法保留。

### 11.2 为什么不继续尝试前面的 P2？

P2「苹果很脆」恰好只有 4 个字，理论上能够放得下。

但代码使用的是：

```python
break
```

一旦遇到无法保留的段落，就会结束整个循环。

这样做可以保证重叠内容始终来自上一个 Chunk 连续的尾部。

如果跳过 P3，直接保留更早的 P2，那么两个文本块之间就会出现上下文断层。

```text
原始顺序

P1 → P2 → P3 → P4

如果跳过 P3 保留 P2

Chunk 2 = [P2, P3]
Chunk 3 = [P2, P4]
```

此时 P2 和 P4 被直接拼在了一起，中间的 P3 却消失了。

因此，在这种按完整段落进行重叠的实现中：

> overlap_tokens 表示允许保留的最大重叠容量。
>
> 实际重叠数量可能小于这个值，甚至为 0。

---

## 十二、第 6 轮：最后一个段落如何处理？

现在：

```python
i = 3

cur = []

cur_tokens = 0
```

再次尝试放入 P4。

```python
0 + 3 <= 10

# True
```

执行：

```python
cur.append(p)
cur_tokens += p_tokens
i += 1
```

得到：

```python
cur = [P4]
cur_tokens = 3
i = 4
```

此时循环条件：

```python
i < len(paragraphs)

4 < 4

# False
```

整个 `while` 循环结束。

但是最后一个箱子还没有保存。

所以循环外面还有一段收尾代码。

```python
if cur:

    content = "\n\n".join(
        x["content"] for x in cur
    )

    start = cur[0]["start"]

    end = cur[-1]["end"]

    heading_path = next(
        (
            x["heading_path"]
            for x in reversed(cur)
            if x.get("heading_path")
        ),
        None
    )

    chunks.append({
        "content": content,
        "start": start,
        "end": end,
        "heading_path": heading_path,
    })
```

最终将 P4 单独保存为第三个 Chunk。

这个逻辑和上一篇笔记中的：

```python
flush_buf(char_pos)
```

非常相似。

循环内部依赖某个条件触发保存，而最后剩下的内容可能始终没有遇到触发条件，因此需要在循环结束后主动进行一次收尾。

---

## 十三、将整个执行过程放在一起看

现在再回头看整个 `while` 循环，变量的变化就非常清楚了。

下表中的 `i` 表示每一轮执行前的下标，`cur` 表示执行后的状态。

| 轮次 | i | 待处理段落 | 容量判断 | 执行操作 | 执行后的 cur |
| --- | --- | --- | --- | --- | --- |
| 1 | 0 | P1 | 0+4≤10 | 加入 P1 | `[P1]` |
| 2 | 1 | P2 | 4+4≤10 | 加入 P2 | `[P1,P2]` |
| 3 | 2 | P3 | 8+5>10 | 保存 Chunk 1，保留 P2 | `[P2]` |
| 4 | 2 | P3 | 4+5≤10 | 加入 P3 | `[P2,P3]` |
| 5 | 3 | P4 | 9+3>10 | 保存 Chunk 2，无重叠 | `[]` |
| 6 | 3 | P4 | 0+3≤10 | 加入 P4 | `[P4]` |
| 收尾 | 4 | — | — | 保存 Chunk 3 | — |

最终得到三个文本块。

```text
原始段落

┌──────────┬──────────┬────────────┬────────┐
│    P1    │    P2    │     P3     │   P4   │
│ 爱吃水果 │ 苹果很脆 │ 香蕉非常甜 │ 酸酸的 │
└──────────┴──────────┴────────────┴────────┘

Chunk 1
┌──────────┬──────────┐
│    P1    │    P2    │
└──────────┴──────────┘
                ↕ 重叠
           ┌──────────┬────────────┐
           │    P2    │     P3     │
           └──────────┴────────────┘
                     Chunk 2

                                   ┌────────┐
                                   │   P4   │
                                   └────────┘
                                    Chunk 3
```

完整的数据结构为：

```python
chunks = [
    {
        "content": "爱吃水果\n\n苹果很脆",
        "start": 1,
        "end": 22,
        "heading_path": "水果 > 苹果"
    },
    {
        "content": "苹果很脆\n\n香蕉非常甜",
        "start": 18,
        "end": 35,
        "heading_path": "水果 > 香蕉"
    },
    {
        "content": "酸酸的",
        "start": 43,
        "end": 46,
        "heading_path": "水果 > 橘子"
    }
]
```

再统计一下正文长度。

| 文本块 | 包含段落 | 正文字数 | 与上一块重叠字数 |
| --- | --- | --- | --- |
| Chunk 1 | P1、P2 | 8 | 0 |
| Chunk 2 | P2、P3 | 9 | 4 |
| Chunk 3 | P4 | 3 | 0 |

原始正文总长度为：

```text
4 + 4 + 5 + 3 = 16
```

经过分块之后，各个 Chunk 中的正文字数总和为：

```text
8 + 9 + 3 = 20
```

多出来的 4 个字，正好就是被重复保留的「苹果很脆」。

---

## 十四、阅读代码时发现的几个边界问题

理解了正常的执行流程之后，还可以进一步考虑几个特殊情况。

### 14.1 如果单个段落就超过了 Chunk 容量怎么办？

假设：

```python
chunk_tokens = 10

p_tokens = 15

cur_tokens = 0
```

即使当前箱子是空的，也装不下这个段落。

如果循环中只有下面这一个判断：

```python
if cur_tokens + p_tokens <= chunk_tokens:
```

那么程序可能反复进入 `else` 分支，甚至在访问 `cur[0]` 时发生下标越界。

常见的处理方式有两种：

- 对超长段落进行二次切分，例如按照句子继续拆分。
- 允许超长段落独立成为一个 Chunk，前提是满足下游模型的输入限制。

### 14.2 重叠内容会不会导致死循环？

这个问题其实挺有意思。

假设：

```python
chunk_tokens = 10
overlap_tokens = 4
```

当前保留的重叠段落长度为 4，下一个等待加入的段落长度为 8。

```python
4 + 8 = 12 > 10
```

如果程序每次保存后，都重新保留这 4 个 Token，就会出现：

```text
保留 4 个 Token
       ↓
尝试放入 8 个 Token
       ↓
超过容量
       ↓
再次保留 4 个 Token
       ↓
尝试放入 8 个 Token
       ↓
超过容量
       ↓
      ...
```

整个过程中，`i` 始终没有发生变化。

一种解决思路是在提取重叠内容时，提前为下一个段落预留足够的空间。

```python
overlap_budget = min(
    overlap_tokens,
    max(0, chunk_tokens - p_tokens)
)
```

代入刚才的数据：

```python
overlap_budget = min(4, 10 - 8)

# 2
```

这一次最多只能保留 2 个 Token 的重叠内容。

由于之前的完整段落长度为 4，因此直接放弃这次重叠，让新的段落能够正常加入。

### 14.3 一个 Chunk 跨越了多个标题怎么办？

回顾第二个 Chunk：

```python
{
    "content": "苹果很脆\n\n香蕉非常甜",
    "heading_path": "水果 > 香蕉"
}
```

这里其实包含了两个不同标题下的正文。

```text
水果 > 苹果
水果 > 香蕉
```

但原始代码只保留了最后一个有效的标题路径。

如果后续将整个 Chunk 都归类为「香蕉」，那么「苹果很脆」这段内容的标题信息就会丢失。

根据具体业务，可以考虑以下几种处理方式。

- 遇到不同标题时，主动创建新的 Chunk。
- 在 Chunk 中保存多个标题路径。
- 拼接正文时，为每个自然段附带自己的标题路径。

例如：

```text
[水果 > 苹果]
苹果很脆

[水果 > 香蕉]
香蕉非常甜
```

这样即便多个主题出现在同一个 Chunk 中，也能保留各自的上下文。

---

## 十五、整理一个完整的参考实现

根据上面的分析，可以将核心逻辑整理成下面这个版本。

这里使用 `len()` 模拟 Token 长度，方便直接运行和观察结果。实际项目中可以替换成对应模型的 Token 估算函数。

```python
def _approx_token_len(text: str) -> int:
    """演示用：一个字符按一个 Token 计算。"""
    return len(text)


def _chunk_paragraphs(
    paragraphs: list[dict],
    chunk_tokens: int = 10,
    overlap_tokens: int = 4
) -> list[dict]:

    if chunk_tokens <= 0:
        raise ValueError("chunk_tokens 必须大于 0")

    if overlap_tokens < 0:
        raise ValueError("overlap_tokens 不能小于 0")

    chunks = []

    cur = []
    cur_tokens = 0

    i = 0

    def save_chunk(items):
        """将当前段落组合成一个 Chunk。"""

        if not items:
            return

        content = "\n\n".join(
            x["content"] for x in items
        )

        heading_path = next(
            (
                x["heading_path"]
                for x in reversed(items)
                if x.get("heading_path")
            ),
            None
        )

        chunks.append({
            "content": content,
            "start": items[0]["start"],
            "end": items[-1]["end"],
            "heading_path": heading_path
        })

    while i < len(paragraphs):

        p = paragraphs[i]

        p_tokens = _approx_token_len(p["content"]) or 1

        # 单个超长段落独立成块
        if p_tokens > chunk_tokens:

            save_chunk(cur)
            save_chunk([p])

            cur = []
            cur_tokens = 0

            i += 1
            continue

        # 当前 Chunk 能够容纳该段落
        if cur_tokens + p_tokens <= chunk_tokens:

            cur.append(p)
            cur_tokens += p_tokens

            i += 1

        else:

            # 1. 保存当前 Chunk
            save_chunk(cur)

            # 2. 为下一段预留容量
            overlap_budget = min(
                overlap_tokens,
                chunk_tokens - p_tokens
            )

            # 3. 从尾部提取重叠段落
            kept = []
            kept_tokens = 0

            for x in reversed(cur):

                t = _approx_token_len(x["content"]) or 1

                if kept_tokens + t > overlap_budget:
                    break

                kept.append(x)
                kept_tokens += t

            # 4. 恢复原文顺序
            cur = list(reversed(kept))
            cur_tokens = kept_tokens

            # 此处不执行 i += 1
            # 下一轮继续尝试当前段落

    # 保存最后一个 Chunk
    save_chunk(cur)

    return chunks
```

使用前面的水果案例进行调用：

```python
chunks = _chunk_paragraphs(
    paragraphs,
    chunk_tokens=10,
    overlap_tokens=4
)

for i, chunk in enumerate(chunks, start=1):

    print(f"Chunk {i}")

    print(chunk["content"])

    print(f"标题路径：{chunk['heading_path']}")

    print("-" * 30)
```

预期输出如下：

```text
Chunk 1

爱吃水果

苹果很脆

标题路径：水果 > 苹果
------------------------------

Chunk 2

苹果很脆

香蕉非常甜

标题路径：水果 > 香蕉
------------------------------

Chunk 3

酸酸的

标题路径：水果 > 橘子
------------------------------
```

这个参考实现保留了按完整段落重叠的设计，并对超长段落和重复重试进行了处理。

如果业务中要求严格限制最终输入模型的 Token 数量，还需要将拼接时产生的换行符、标题等内容一并纳入 Token 统计，并对超长段落进行二次切分。

---

## 十六、为什么 RAG 中需要 Overlap？

最后再从实际的 RAG 检索场景来看这个问题。

假设原文中存在这样三句话。

```text
P1：Redis 支持多种数据结构。

P2：其中，ZSet 是一种有序集合。

P3：它可以用于实现排行榜功能。
```

如果刚好在 P2 和 P3 之间发生了文本切分：

```text
Chunk 1

Redis 支持多种数据结构。
其中，ZSet 是一种有序集合。
```

```text
Chunk 2

它可以用于实现排行榜功能。
```

现在用户提问：

> Redis 中哪种数据结构可以用来实现排行榜？

如果只检索到了 Chunk 2，大模型看到的是：

```text
它可以用于实现排行榜功能。
```

这里的「它」到底指什么？

由于前面的上下文已经被切走了，仅凭这个文本块很难准确判断。

如果引入 Overlap，将 P2 保留到下一个 Chunk 中：

```text
Chunk 1

Redis 支持多种数据结构。
其中，ZSet 是一种有序集合。
```

```text
Chunk 2

其中，ZSet 是一种有序集合。
它可以用于实现排行榜功能。
```

那么即使只检索到了 Chunk 2，大模型也能够知道「它」指的是 ZSet。

这就是重叠机制的一个主要作用。

**尽可能减少文本切分边界造成的上下文丢失。**

当然，重叠也会带来额外的向量化开销、存储开销，以及检索结果之间的内容重复。

所以 Overlap 的大小需要结合文档结构和实际检索效果进行调整。

---

## 十七、总结

将上一篇笔记和这一篇笔记串联起来，整个文档处理过程就比较清晰了。

```text
                 Markdown 文档
                       │
                       ↓
      _split_paragraphs_with_headings()
                       │
              按标题和自然段切分
                       │
                       ↓
                  Paragraphs
                       │
                       ↓
              _chunk_paragraphs()
                       │
              按容量组合与重叠
                       │
                       ↓
                    Chunks
                       │
                       ↓
                   Embedding
                       │
                       ↓
                   向量数据库
```

上一篇主要解决两个问题：

- 这段正文属于哪个标题？
- 这段正文在原文的什么位置？

这一篇则进一步解决：

- 哪些段落应该组合成一个文本块？
- 当前文本块什么时候应该保存？
- 相邻文本块之间应该保留哪些共同内容？

而对于整个 `_chunk_paragraphs()` 函数，我觉得最方便的理解方式就是装箱。

> **cur 是当前正在装的箱子。**
>
> **cur_tokens 是箱子已经使用的容量。**
>
> **i 是下一个等待装箱的段落下标。**
>
> **Overlap 是从上一个箱子的尾部保留到下一个箱子的内容。**

装得下就放进去，然后移动 `i`。

装不下就保存当前箱子，提取重叠内容，准备一个新箱子。

至于刚才没有装进去的那一段，让它留在原地，下一轮继续尝试。
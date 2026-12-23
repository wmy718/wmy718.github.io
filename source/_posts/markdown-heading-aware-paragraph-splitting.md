---
title: 如何让 AI 知道一段文字属于哪个标题？从一段 Python 代码理解 Markdown 语义切分
date: 2026-12-23 21:07:36
categories:
  - 学习思考
tags:
  - Python
  - Markdown
  - RAG
  - 文本切分
  - 语义切分
  - 栈
  - 文档解析
description: 将 Markdown 文档切分成一个个段落时，如何保留每段文字所属的标题层级？本文通过一个简单的水果分类案例，逐行模拟 Python
  代码的执行过程，观察标题栈、缓冲区和字符位置的变化，理解文档切分过程中如何保留上下文信息，以及这一机制在 RAG 知识库中的作用。
---

在做 RAG 知识库的时候，我们通常需要将一篇很长的文档切分成多个较小的文本块，再进行向量化、存储和检索。

这里有一个很容易被忽略的问题。

假设我们从一篇文档中切分出了这样一句话：

> 很脆。

如果单独把这句话交给大模型，它能知道是谁很脆吗？

可能是苹果，可能是梨，也可能是刚炸出来的薯条。

但如果我们在切分的时候，顺便把这句话所属的标题也记录下来：

```text
水果 > 苹果

很脆。
```

那么这段文字的含义就清晰多了。

这篇笔记主要记录一下，如何通过一个简单的 Python 函数，在切分 Markdown 文档的同时，保留每个段落所属的标题层级。

其中比较值得理解的地方有三个：

- 如何使用栈维护当前的标题层级？
- 为什么正文需要一个缓冲区？
- 为什么循环结束后还需要额外调用一次 `flush_buf()`？

---

## 一、我们希望实现什么效果？

假设输入的 Markdown 文档如下：

```markdown
# 水果
## 苹果
很脆。

## 香蕉
很甜。
```

从人的角度来看，这篇文档的结构非常简单。

```text
水果
 ├── 苹果
 │    └── 很脆。
 │
 └── 香蕉
      └── 很甜。
```

我们希望程序能够将它转换成下面这样的结构化数据。

```python
[
    {
        "content": "很脆。",
        "heading_path": "水果 > 苹果",
        "start": 11,
        "end": 14
    },
    {
        "content": "很甜。",
        "heading_path": "水果 > 香蕉",
        "start": 22,
        "end": 25
    }
]
```

每个段落都会携带四个字段。

| 字段 | 含义 |
| --- | --- |
| `content` | 当前段落的正文 |
| `heading_path` | 当前段落所属的标题路径 |
| `start` | 正文在原文中的起始字符下标 |
| `end` | 正文在原文中的结束位置，不包含该位置 |

这里使用 Python 的左闭右开区间，并假设原文使用 `\n` 换行。

这样，理论上就可以通过下面的方式找到对应的原文。

```python
text[start:end]
```

不过，原始代码中的字符位置采用了近似计算，实际运行结果会有一点偏移。这个问题后面再单独分析。

---

## 二、先认识四个核心变量

在进入循环之前，代码会先完成一些准备工作。

```python
lines = text.splitlines()

heading_stack = []
buf = []
paragraphs = []
char_pos = 0
```

### 2.1 lines —— 把整篇文章拆成一行一行

```python
lines = text.splitlines()
```

执行之后得到：

```python
lines = [
    '# 水果',     # 第 0 行
    '## 苹果',    # 第 1 行
    '很脆。',     # 第 2 行
    '',           # 第 3 行
    '## 香蕉',    # 第 4 行
    '很甜。'      # 第 5 行
]
```

`splitlines()` 会按照换行符拆分文本，默认情况下，每一行末尾的换行符都会被去掉。

这样我们就可以通过一个 `for` 循环，逐行读取整篇文章。

```python
for ln in lines:
    raw = ln
```

### 2.2 heading_stack —— 我现在读到了哪个标题下面？

```python
heading_stack = []
```

这里使用一个 Python 列表模拟栈，记录当前的标题路径。

例如：

```markdown
# 深度学习
## Transformer
### Self-Attention
```

当程序读到 `Self-Attention` 时，标题栈中的内容就是：

```python
heading_stack = [
    "深度学习",
    "Transformer",
    "Self-Attention"
]
```

如果使用下面的代码：

```python
" > ".join(heading_stack)
```

就可以得到完整的标题路径。

```text
深度学习 > Transformer > Self-Attention
```

我觉得可以把它理解成电脑文件管理器中的当前目录。

```text
深度学习/
└── Transformer/
    └── Self-Attention/
         └── 当前正在阅读的正文
```

每当进入新的标题，就相当于进入了一个新的目录。

### 2.3 buf —— 暂时存放还没有读完的正文

```python
buf = []
```

`buf` 是 buffer 的缩写，也就是缓冲区。

为什么需要这个变量？

假设 Markdown 中有这样一段正文：

```markdown
## 苹果
苹果很脆。
水分也很充足。
我比较喜欢吃苹果。
```

虽然这三句话分别占了三行，但它们属于同一个自然段。

如果每读取一行就直接保存一次，最终就会得到三个独立的文本块。

为了让连续的正文保留在一起，我们可以先把它们放进一个临时列表。

```python
buf = [
    "苹果很脆。",
    "水分也很充足。",
    "我比较喜欢吃苹果。"
]
```

等到遇见空行、新标题或者文档结束时，再通过下面的代码将它们合并。

```python
content = "\n".join(buf).strip()
```

最终得到一个完整的段落。

### 2.4 paragraphs —— 存放最终切分结果

```python
paragraphs = []
```

每当一个段落读取完毕，就将正文、标题路径以及位置信息打包成一个字典，放入这个列表。

```python
paragraphs.append({
    "content": content,
    "heading_path": " > ".join(heading_stack),
    "start": start,
    "end": end
})
```

函数最后返回的就是这个列表。

### 2.5 char_pos —— 记录当前读到了哪里

```python
char_pos = 0
```

它用来记录程序当前扫描到了原文的哪个字符位置。

原始代码的更新方式如下：

```python
char_pos += len(raw) + 1
```

为什么还需要加 1？

因为前面使用了 `splitlines()`，每行末尾的换行符已经被去掉了。

假设原文为：

```python
"# 水果\n"
```

那么：

```python
len("# 水果")    # 4
len("# 水果\n")  # 5
```

因此原始代码通过额外的 `+1`，把被去掉的换行符计算进去。

---

## 三、先搞懂 flush_buf() 到底在干什么

在正式进入循环之前，还有一个非常重要的内部函数。

```python
def flush_buf(end_pos: int):
    if not buf:
        return

    content = "\n".join(buf).strip()

    if not content:
        return

    paragraphs.append({
        "content": content,
        "heading_path": (
            " > ".join(heading_stack)
            if heading_stack else None
        ),
        "start": max(0, end_pos - len(content)),
        "end": end_pos,
    })
```

`flush` 在这里可以理解成将缓冲区中的内容写入最终结果。

整个函数做了四件事。

### 第一步：判断缓冲区里有没有东西

```python
if not buf:
    return
```

假如当前的缓冲区是：

```python
buf = []
```

说明还没有读取到正文，直接退出即可。

### 第二步：将多行正文合并

```python
content = "\n".join(buf).strip()
```

假如：

```python
buf = ["苹果很脆。", "水分很足。"]
```

那么合并之后就是：

```python
content = "苹果很脆。\n水分很足。"
```

### 第三步：获取当前正文的标题路径

```python
" > ".join(heading_stack)
```

假如：

```python
heading_stack = ["水果", "苹果"]
```

就会得到：

```text
水果 > 苹果
```

### 第四步：将段落写入最终结果

```python
paragraphs.append({
    "content": content,
    "heading_path": heading_path,
    "start": start,
    "end": end
})
```

整个过程可以画成下面这样。

```text
heading_stack                 buf
["水果", "苹果"]              ["很脆。"]
       │                         │
       │       flush_buf()       │
       └────────────┬────────────┘
                    ↓
          ┌────────────────────┐
          │ content            │
          │ 很脆。             │
          │                    │
          │ heading_path       │
          │ 水果 > 苹果        │
          │                    │
          │ start / end        │
          └─────────┬──────────┘
                    ↓
               paragraphs
```

这里还有一个 Python 的知识点。

为什么 `flush_buf()` 只接收了一个 `end_pos` 参数，却能够直接使用外面的 `buf`、`heading_stack` 和 `paragraphs`？

因为它是定义在外层函数内部的嵌套函数，可以访问外层作用域中的变量，这里涉及 Python 的闭包机制。

另外，原始版本的 `flush_buf()` 只负责写入结果，清空缓冲区的操作由外面的代码完成。

这个细节其实还隐藏着一个小问题，后面会提到。

---

## 四、跟着 for 循环逐行执行一遍

现在回到最开始的水果案例。

```markdown
# 水果
## 苹果
很脆。

## 香蕉
很甜。
```

循环开始之前，四个核心变量的状态如下：

```python
heading_stack = []
buf = []
paragraphs = []
char_pos = 0
```

在阅读代码时，我觉得最有效的方法就是拿一个足够小的例子，观察每一行代码执行之后，变量到底发生了什么变化。

### 第 1 步：读到 `# 水果`

程序首先判断：

```python
if raw.strip().startswith("#"):
```

条件成立，进入标题处理分支。

首先执行：

```python
flush_buf(char_pos)
```

此时：

```python
buf = []
```

所以函数直接返回。

接下来计算标题级别。

```python
level = len(raw) - len(raw.lstrip('#'))
```

将具体数据代入：

```python
raw = "# 水果"

len(raw)                 # 4
raw.lstrip('#')          # " 水果"
len(raw.lstrip('#'))     # 3

level = 4 - 3            # 1
```

这个写法其实就是通过字符串长度的差值，计算开头有几个 `#`。

然后提取标题名称。

```python
title = raw.lstrip('#').strip()

# title = "水果"
```

接下来判断是否需要回退标题栈。

```python
if level <= len(heading_stack):
    heading_stack = heading_stack[:level-1]
```

此时：

```python
1 <= 0  # False
```

所以直接追加标题。

```python
heading_stack.append("水果")
```

最后更新字符位置。

```python
char_pos += 4 + 1
```

此刻变量状态如下：

```python
heading_stack = ["水果"]
buf = []
paragraphs = []
char_pos = 5
```

程序已经知道，接下来读到的内容属于「水果」这个一级标题。

### 第 2 步：读到 `## 苹果`

同样进入标题处理分支。

```python
flush_buf(5)
```

缓冲区依然为空，直接返回。

计算标题级别和名称：

```python
level = 2
title = "苹果"
```

当前标题栈为：

```python
heading_stack = ["水果"]
```

判断：

```python
2 <= 1  # False
```

说明当前标题层级比已有路径更深，因此保留上一级标题，直接追加新标题。

```python
heading_stack.append("苹果")
```

此刻变量状态如下：

```python
heading_stack = ["水果", "苹果"]
buf = []
paragraphs = []
char_pos = 11
```

当前的标题结构也就变成了：

```text
水果
 └── 苹果  ← 当前所在位置
```

### 第 3 步：读到 `很脆。`

这一行既没有以 `#` 开头，也不是空行，因此进入正文处理分支。

```python
else:
    buf.append(raw)
```

执行之后：

```python
buf = ["很脆。"]
```

此刻变量状态如下：

```python
heading_stack = ["水果", "苹果"]
buf = ["很脆。"]
paragraphs = []
char_pos = 15
```

注意，此时 `paragraphs` 依然是空的。

因为程序还不知道下一行是否属于同一个自然段。

假如下一行是：

```text
水分很足。
```

程序就会继续追加。

```python
buf = ["很脆。", "水分很足。"]
```

等确定这一段结束之后，再统一保存。

### 第 4 步：读到空行

```python
raw = ""
```

此时满足：

```python
if raw.strip() == "":
```

于是执行：

```python
flush_buf(char_pos)
buf = []
```

这一次，缓冲区终于有内容了。

```python
buf = ["很脆。"]
```

进入 `flush_buf(15)` 后：

```python
content = "\n".join(buf).strip()

# content = "很脆。"
```

获取标题路径：

```python
heading_path = " > ".join(heading_stack)

# heading_path = "水果 > 苹果"
```

按照原始代码计算位置：

```python
start = 15 - 3  # 12
end = 15
```

然后将结果写入 `paragraphs`，并清空缓冲区。

此刻变量状态如下：

```python
heading_stack = ["水果", "苹果"]

buf = []

paragraphs = [
    {
        "content": "很脆。",
        "heading_path": "水果 > 苹果",
        "start": 12,
        "end": 15
    }
]

char_pos = 16
```

至此，第一个段落已经完成切分。

这里还有一个值得注意的地方。

**遇到空行时，只清空正文缓冲区，标题栈依然保留。**

因为同一个标题下面，完全可以存在多个自然段。

例如：

```markdown
## 苹果
苹果很脆。

苹果也很甜。
```

这两段正文都应该属于「水果 > 苹果」。

### 第 5 步：读到 `## 香蕉`

我觉得这是整个函数中最值得理解的一步。

此时标题栈为：

```python
heading_stack = ["水果", "苹果"]
```

新标题的信息为：

```python
level = 2
title = "香蕉"
```

接下来执行：

```python
if level <= len(heading_stack):
    heading_stack = heading_stack[:level-1]
```

将数据代入：

```python
if 2 <= 2:
    heading_stack = heading_stack[:1]
```

条件成立。

因此：

```python
["水果", "苹果"][:1]

# 得到 ["水果"]
```

然后执行：

```python
heading_stack.append("香蕉")
```

最终得到：

```python
heading_stack = ["水果", "香蕉"]
```

整个变化过程如下：

```text
第一步：原有标题栈

┌──────────┐
│   苹果   │  二级标题
├──────────┤
│   水果   │  一级标题
└──────────┘

       ↓ 回退到上一级

┌──────────┐
│   水果   │  一级标题
└──────────┘

       ↓ 加入新的二级标题

┌──────────┐
│   香蕉   │  二级标题
├──────────┤
│   水果   │  一级标题
└──────────┘
```

为什么需要回退？

因为「苹果」和「香蕉」都是二级标题，它们在文档结构中是兄弟关系。

正确的结构为：

```text
水果
 ├── 苹果
 └── 香蕉
```

如果直接执行 `append()`，就会得到：

```python
["水果", "苹果", "香蕉"]
```

对应的结构会变成：

```text
水果
 └── 苹果
      └── 香蕉
```

显然，这里的层级关系就乱了。

所以这行代码：

```python
heading_stack = heading_stack[:level-1]
```

可以理解成：

> 遇到一个新的第 N 级标题时，保留它前面的 N-1 级父标题，然后加入当前标题。

在标题层级连续的情况下，这个逻辑非常直观。

此刻变量状态如下：

```python
heading_stack = ["水果", "香蕉"]

buf = []

paragraphs = [
    {
        "content": "很脆。",
        "heading_path": "水果 > 苹果",
        "start": 12,
        "end": 15
    }
]

char_pos = 22
```

### 第 6 步：读到 `很甜。`

进入正文分支。

```python
buf.append("很甜。")
```

更新字符位置：

```python
char_pos = 22 + 3 + 1
```

此刻变量状态如下：

```python
heading_stack = ["水果", "香蕉"]

buf = ["很甜。"]

paragraphs = [
    {
        "content": "很脆。",
        "heading_path": "水果 > 苹果",
        "start": 12,
        "end": 15
    }
]

char_pos = 26
```

此时所有行都已经读取完毕。

但是仔细观察一下，`paragraphs` 中依然只有一条数据。

香蕉对应的正文还留在 `buf` 里面。

---

## 五、为什么循环结束后，还需要调用一次 flush_buf()？

原始代码在 `for` 循环外面，还有这样一行：

```python
flush_buf(char_pos)
```

刚开始看到这里时，可能会觉得前面已经调用过好几次了，为什么还要再调用一次？

回顾一下，循环内部什么时候会调用 `flush_buf()`：

- 遇到新的标题。
- 遇到空行。

但是文档的最后一段正文，后面可能既没有新的标题，也没有空行。

```markdown
## 香蕉
很甜。
```

程序读完「很甜。」之后，就直接退出循环了。

此时：

```python
buf = ["很甜。"]
```

如果没有最后这一次 `flush_buf()`，最后一个段落就会丢失。

因此，需要在循环结束后主动进行一次收尾操作。

```python
flush_buf(26)
```

最终，按照原始代码得到的结果为：

```python
[
    {
        "content": "很脆。",
        "heading_path": "水果 > 苹果",
        "start": 12,
        "end": 15
    },
    {
        "content": "很甜。",
        "heading_path": "水果 > 香蕉",
        "start": 23,
        "end": 26
    }
]
```

两个段落都成功保留了自己的标题路径。

---

## 六、把整个执行过程放在一起看

如果只观察变量的变化，整个函数的执行过程其实非常清晰。

| 当前读取内容 | heading_stack | buf | 已保存段落数 | char_pos |
| --- | --- | --- | --- | --- |
| 初始化 | `[]` | `[]` | 0 | 0 |
| `# 水果` | `[水果]` | `[]` | 0 | 5 |
| `## 苹果` | `[水果, 苹果]` | `[]` | 0 | 11 |
| `很脆。` | `[水果, 苹果]` | `[很脆。]` | 0 | 15 |
| 空行 | `[水果, 苹果]` | `[]` | 1 | 16 |
| `## 香蕉` | `[水果, 香蕉]` | `[]` | 1 | 22 |
| `很甜。` | `[水果, 香蕉]` | `[很甜。]` | 1 | 26 |
| 循环结束 | `[水果, 香蕉]` | `[很甜。]` | 2 | 26 |

从整体上来看，这个函数其实就是不断重复下面这个过程。

```text
                  逐行读取 Markdown
                          │
                          ↓
                    判断当前行类型
                          │
           ┌──────────────┼──────────────┐
           ↓              ↓              ↓
         标题行          空行           正文行
           │              │              │
           ↓              ↓              ↓
       保存已有正文    保存已有正文    追加到 buf
           │              │
           ↓              ↓
       更新标题栈      清空 buf
           │              │              │
           └──────────────┼──────────────┘
                          ↓
                     读取下一行
                          │
                          ↓
                      文档结束
                          │
                          ↓
                   保存剩余的正文
                          │
                          ↓
                   返回 paragraphs
```

---

## 七、再深入理解一下标题栈

前面的例子只有两级标题。

如果标题层级更多，又会发生什么？

假设现在有这样一篇 Markdown 文档。

```markdown
# 深度学习

## CNN

### 卷积层

### 池化层

## Transformer

### Attention

#### Multi-Head Attention

# 强化学习
```

按照前面的逻辑依次执行：

| 读取到的标题 | 标题栈中的内容 |
| --- | --- |
| `# 深度学习` | 深度学习 |
| `## CNN` | 深度学习 > CNN |
| `### 卷积层` | 深度学习 > CNN > 卷积层 |
| `### 池化层` | 深度学习 > CNN > 池化层 |
| `## Transformer` | 深度学习 > Transformer |
| `### Attention` | 深度学习 > Transformer > Attention |
| `#### Multi-Head Attention` | 深度学习 > Transformer > Attention > Multi-Head Attention |
| `# 强化学习` | 强化学习 |

这里可以归纳出三种情况。

### 情况一：进入更深一级的标题

```text
深度学习 > Transformer

        ↓ 读到 ### Attention

深度学习 > Transformer > Attention
```

直接追加。

### 情况二：遇到同级标题

```text
深度学习 > CNN > 卷积层

        ↓ 读到 ### 池化层

深度学习 > CNN > 池化层
```

删除原来的同级标题，再追加新标题。

### 情况三：回到更高一级的标题

```text
深度学习 > CNN > 卷积层

        ↓ 读到 ## Transformer

深度学习 > Transformer
```

删除当前层级及其下方的所有标题，再追加新标题。

这也让我理解了，为什么这里适合使用栈这种数据结构。

越晚进入的标题层级，在回退时越先离开，正好符合栈的后进先出（LIFO）特点。

---

## 八、原始代码中几个值得改进的地方

在逐行模拟的过程中，还可以发现几个容易忽略的问题。

### 8.1 遇到新标题时，没有清空缓冲区

原始代码中的标题分支为：

```python
if raw.strip().startswith("#"):
    flush_buf(char_pos)

    # 更新标题栈
    ...
```

而空行分支为：

```python
if raw.strip() == "":
    flush_buf(char_pos)
    buf = []
```

可以看到，标题分支调用了 `flush_buf()`，却没有清空 `buf`。

前面的水果案例恰好在两个段落之间存在空行，所以没有暴露这个问题。

如果我们去掉中间的空行：

```markdown
# 水果
## 苹果
很脆。
## 香蕉
很甜。
```

当程序读取到 `## 香蕉` 时，会先保存苹果的正文。

但此时：

```python
buf = ["很脆。"]
```

缓冲区中的内容依旧存在。

接着读取「很甜。」之后：

```python
buf = ["很脆。", "很甜。"]
```

最终就会错误地得到：

```python
{
    "content": "很脆。\n很甜。",
    "heading_path": "水果 > 香蕉"
}
```

一个比较简单的解决方案，就是在 `flush_buf()` 内部完成清空操作。

```python
def flush_buf(end_pos):
    if not buf:
        return

    content = "\n".join(buf).strip()

    # 保存结果
    ...

    buf.clear()
```

这样每次完成写入之后，缓冲区都会自动清空。

### 8.2 字符位置存在偏移

原始代码采用：

```python
char_pos += len(raw) + 1
```

然后通过：

```python
start = end_pos - len(content)
```

反推出正文的起始位置。

在我们的例子中：

```python
text = "# 水果\n## 苹果\n很脆。\n\n## 香蕉\n很甜。"
```

原文的字符下标如下：

```text
下标    字符
  0      #
  1     空格
  2      水
  3      果
  4      \n
  5      #
  6      #
  7     空格
  8      苹
  9      果
 10      \n
 11      很
 12      脆
 13      。
 14      \n
 15      \n
```

正确的切片应该是：

```python
text[11:14]

# "很脆。"
```

而原始代码计算出来的结果为：

```python
text[12:15]

# "脆。\n"
```

原因在于，`char_pos` 已经将正文末尾的换行符计算进去了，而 `content.strip()` 又去掉了末尾的空白字符。

除此之外，如果文档使用 Windows 的 `\r\n` 换行符，或者最后一行没有换行符，固定加 1 的方式也会产生误差。

更准确的做法是：

```python
lines = text.splitlines(keepends=True)
```

保留原始换行符，并在读取正文的第一行时直接记录起始位置。

这样就可以根据原文真实的字符长度推进位置。

### 8.3 标题层级不连续的问题

假设 Markdown 中出现了跳级标题。

```markdown
# 水果
### 苹果
### 香蕉
```

此时原始代码在读取完苹果之后：

```python
heading_stack = ["水果", "苹果"]
```

读取香蕉时：

```python
level = 3

len(heading_stack) = 2
```

判断条件：

```python
3 <= 2  # False
```

于是直接追加，错误地得到：

```text
水果 > 苹果 > 香蕉
```

这是因为原始代码默认了栈的长度等于当前标题的级别。

更稳妥的方式是同时存储标题名称和标题级别。

```python
heading_stack = [
    (1, "水果"),
    (3, "苹果")
]
```

遇到新标题时，通过实际的标题级别进行判断。

```python
while heading_stack and heading_stack[-1][0] >= level:
    heading_stack.pop()

heading_stack.append((level, title))
```

只要栈顶标题的级别数值大于或等于新标题的级别，就将其弹出。

这样即使文档中存在跳级标题，也能够正确维护标题路径。

---

## 九、改进后的完整代码

结合前面的分析，可以将原始代码整理成下面这个版本。

```python
import re
from typing import List, Dict


def _split_paragraphs_with_headings(text: str) -> List[Dict]:
    """按照 Markdown 标题层级切分自然段。"""

    # 保留真实的换行符
    lines = text.splitlines(keepends=True)

    # 保存 (标题级别, 标题名称)
    heading_stack = []

    # 最终输出结果
    paragraphs = []

    # 正文缓冲区
    buf = []

    # 当前字符位置
    char_pos = 0

    # 当前段落的起始位置
    paragraph_start = 0

    def flush_buf():
        """保存当前段落，并清空缓冲区。"""

        if not buf:
            return

        raw_content = "".join(buf)
        content = raw_content.strip()

        if content:
            # 计算正文开头被去掉的空白字符数量
            leading_spaces = (
                len(raw_content) - len(raw_content.lstrip())
            )

            start = paragraph_start + leading_spaces
            end = start + len(content)

            # 提取标题名称并拼接路径
            heading_path = " > ".join(
                title for _, title in heading_stack
            )

            paragraphs.append({
                "content": content,
                "heading_path": heading_path or None,
                "start": start,
                "end": end,
            })

        buf.clear()

    for raw in lines:

        stripped = raw.strip()

        # 识别常见的 Markdown 一级至六级标题
        match = re.match(r"^(#{1,6})\s+(.+)$", stripped)

        if match:
            # 先保存上一个标题下的正文
            flush_buf()

            level = len(match.group(1))
            title = match.group(2).strip()

            # 弹出同级标题以及更深层的标题
            while heading_stack and heading_stack[-1][0] >= level:
                heading_stack.pop()

            heading_stack.append((level, title))

        elif not stripped:
            # 空行意味着当前自然段结束
            flush_buf()

        else:
            # 第一次读取当前段落时，记录起始位置
            if not buf:
                paragraph_start = char_pos

            buf.append(raw)

        # 根据原始行的真实长度更新位置
        char_pos += len(raw)

    # 保存最后一个段落
    flush_buf()

    # 保留原始代码中的兜底逻辑
    if not paragraphs:
        paragraphs.append({
            "content": text,
            "heading_path": None,
            "start": 0,
            "end": len(text),
        })

    return paragraphs
```

使用最开始的例子进行调用：

```python
text = """# 水果
## 苹果
很脆。

## 香蕉
很甜。"""

result = _split_paragraphs_with_headings(text)

for item in result:
    print(item)
```

得到的结果为：

```python
{
    'content': '很脆。',
    'heading_path': '水果 > 苹果',
    'start': 11,
    'end': 14
}

{
    'content': '很甜。',
    'heading_path': '水果 > 香蕉',
    'start': 22,
    'end': 25
}
```

还可以通过一个简单的断言检查位置是否正确。

```python
for item in result:
    start = item["start"]
    end = item["end"]

    assert text[start:end] == item["content"]
```

这个版本适合处理以普通标题和自然段为主的 Markdown 文档。

如果需要进一步处理代码块中的 `#` 注释、表格、列表、引用块等复杂结构，可以使用 Markdown 解析器构建语法树，再根据不同节点类型进行切分。

---

## 十、这种切分方式在 RAG 中有什么作用？

回到最开始的问题。

为什么我们需要花这么多精力维护一个 `heading_stack`？

假设现在有一份文档：

```markdown
# 数据库

## MySQL

默认端口是 3306。

## Redis

默认端口是 6379。
```

如果切分之后只保留正文，那么得到的两个文本块就是：

```text
Chunk 1：默认端口是 3306。

Chunk 2：默认端口是 6379。
```

当用户提问：

> Redis 的默认端口是多少？

此时，两个文本块中甚至都没有出现 Redis 这个关键词。

如果我们在切分时保留标题路径，就可以得到：

```python
{
    "content": "默认端口是 6379。",
    "heading_path": "数据库 > Redis"
}
```

在后续的向量化阶段，可以将标题路径和正文拼接起来。

```python
embedding_text = (
    f"{heading_path}\n\n{content}"
    if heading_path else content
)
```

实际送入 Embedding 模型的内容就变成了：

```text
数据库 > Redis

默认端口是 6379。
```

这样，文本块本身就携带了更多与问题相关的上下文信息，有助于提高检索的准确性。

整个过程可以简单理解为：

```text
            Markdown 原始文档
                     │
                     ↓
              识别标题层级
                     │
                     ↓
              按自然段切分
                     │
                     ↓
            正文 + 标题路径
                     │
                     ↓
              Embedding 向量化
                     │
                     ↓
                向量数据库
                     │
                     ↓
                 相似度检索
                     │
                     ↓
                大模型生成回答
```

此外，保留下来的 `start` 和 `end` 也可以用于后续的原文定位、引用高亮以及检索结果溯源。

当然，如果只是将 `heading_path` 存入数据库的元数据字段，而向量化时完全没有使用它，那么标题信息不会自动参与向量相似度计算。

至于是在向量化时拼接标题，还是在检索后补充标题上下文，可以根据具体业务进行选择。

---

## 十一、总结

回过头来看，这个函数其实只需要记住四个变量。

| 变量 | 它负责回答的问题 |
| --- | --- |
| `heading_stack` | 我现在读到了哪个标题下面？ |
| `buf` | 当前这一段已经读了哪些内容？ |
| `paragraphs` | 哪些段落已经整理好了？ |
| `char_pos` | 我现在读到了原文的哪个位置？ |

再记住三个时机。

- **遇到正文**，先放入缓冲区。
- **遇到空行或新标题**，保存上一段正文。
- **遇到文档结束**，将缓冲区中剩余的内容保存下来。

我觉得这段代码最有意思的地方，是把平时学习数据结构时接触到的栈，应用到了实际的 AI 开发场景中。

栈负责维护文档的层级关系，缓冲区负责维护自然段的完整性，字符位置负责记录内容在原文中的位置。

而这些信息最终都服务于同一个目的。

**当一段文字脱离原始文档、被单独检索出来时，它依然能够告诉我们自己在讲什么、属于哪里，以及从哪里来。**
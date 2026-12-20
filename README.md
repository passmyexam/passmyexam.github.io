# PassMyExam · Qwen3.5-2B for WebLLM

This branch contains the complete MLC checkpoint for English study generation. Its 31 weight shards total 1,059,315,328 bytes. All files are stored in Git. The separate Pages branch keeps the site build small.

## Restore and verify

```sh
git clone --single-branch --depth 1 --branch qwen3.5-2b https://github.com/passmyexam/passmyexam.github.io.git qwen35
cd qwen35
python3 restore.py
```

The script reconstructs the 254,279,680-byte embedding shard from seven ordered pieces of at most 40 MiB. It verifies all 38 original files against SHA256SUMS offline. Use the matching Qwen3.5-2B-q4f32_1 WebGPU library and the application in the gh-pages branch to run inference.

## Provenance

- [Qwen3.5-2B by the Qwen team](https://huggingface.co/Qwen/Qwen3.5-2B), licensed under [Apache 2.0](LICENSE).
- [MLC quantization and tokenizer at revision d835e5c](https://huggingface.co/mlc-ai/Qwen3.5-2B-q4f32_1-MLC/tree/d835e5c41aa56174d915e8a3940cde599d3f5a30). The site uses this pinned upstream snapshot for browser caching. We split the first shard for Git storage and excluded the original hosting provider's Git LFS attributes. The restored checkpoint is byte-identical to the upstream files.

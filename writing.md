---
layout: page
title: Writing
permalink: /writing/
---

<ul class="cards">
  {% for post in site.posts %}
  <li><a href="{{ post.url | relative_url }}">
    {% if post.image %}<img src="{{ post.image | relative_url }}" alt="">{% endif %}
    <span class="when">{{ post.date | date: "%Y" }}</span>
    <span class="card-title">{{ post.title }}</span>
  </a></li>
  {% endfor %}
</ul>

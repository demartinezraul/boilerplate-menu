# Como configurar o projeto?

- O projeto roda com [Docker](https://www.docker.com/) e Docker Compose; não é preciso instalar Node.js nem MongoDB localmente.
- Este projeto utiliza Node.js com [Typescript](https://www.typescriptlang.org/).
- Disponibilizamos duas coleções prontas localizadas na pasta `.docs/` para importar no [Insomnia](https://insomnia.rest/) e no [Postman](https://www.postman.com/) para realizar os testes, porém sinta-se à vontade para utilizar qualquer plataforma de cliente de API que preferir.
- Qualquer variável de ambiente utilizada deve ser declarada no arquivo `.env.example` e chamada no projeto através do comando `process.env` (ex. `process.env.MONGO_URL`). No Docker Compose, os valores ficam no `docker-compose.yml` da raiz.
- Na raiz do repositório, inicialize o projeto através do comando `docker compose up --build -d`.
- O projeto utiliza o [tsx](https://tsx.is/) em modo `watch`, logo as atualizações feitas ao código durante o desenvolvimento são automaticamente capturadas e o servidor é reiniciado sem intervenção manual.
- Caso tenha tudo ocorrido de acordo, `docker compose logs api` deverá apresentar a seguinte saída:

```sh
> tsx watch src/server.ts

MongoDB connection established
Server is running at http://localhost:8000
```

- Os testes rodam dentro do container com `docker compose exec api npm test`. Mais detalhes no [readme da raiz](../readme.md).

using MELIO.Api.Auth;
using MELIO.Api.Controllers;
using MELIO.Api.Data;
using MELIO.Api.Dtos;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace MELIO.Api.Tests;

public sealed class AuthControllerTests
{
    [Fact]
    public async Task RegistrationHashesPasswordAndLoginReturnsToken()
    {
        await using var db = CreateDb();
        var hasher = new PasswordHasher<User>();
        var controller = new AuthController(db, hasher, new TestTokenService());

        var register = await controller.Register(new RegisterRequestDto
        {
            Name = "  MELIO Learner ",
            Email = "  Learner@Example.Test ",
            Password = "Correct-Horse-123"
        }, CancellationToken.None);

        var created = Assert.IsType<CreatedAtActionResult>(register.Result);
        var response = Assert.IsType<AuthResponseDto>(created.Value);
        Assert.Equal("test-access-token", response.AccessToken);
        Assert.Equal("MELIO Learner", response.User.Name);
        Assert.Equal("learner@example.test", response.User.Email);

        var stored = await db.Users.SingleAsync();
        Assert.NotEqual("Correct-Horse-123", stored.PasswordHash);
        Assert.Equal(PasswordVerificationResult.Success,
            hasher.VerifyHashedPassword(stored, stored.PasswordHash, "Correct-Horse-123"));

        var login = await controller.Login(new LoginRequestDto
        {
            Email = "LEARNER@example.test",
            Password = "Correct-Horse-123"
        }, CancellationToken.None);
        var loginResponse = Assert.IsType<AuthResponseDto>(Assert.IsType<OkObjectResult>(login.Result).Value);
        Assert.Equal(stored.Id, loginResponse.User.Id);

        var invalidLogin = await controller.Login(new LoginRequestDto
        {
            Email = "learner@example.test",
            Password = "Wrong-Password-123"
        }, CancellationToken.None);
        Assert.IsType<UnauthorizedObjectResult>(invalidLogin.Result);
    }

    [Fact]
    public async Task RegistrationRejectsDuplicateNormalizedEmail()
    {
        await using var db = CreateDb();
        var controller = new AuthController(db, new PasswordHasher<User>(), new TestTokenService());
        var request = new RegisterRequestDto
        {
            Name = "Learner", Email = "same@example.test", Password = "Password-123"
        };

        Assert.IsType<CreatedAtActionResult>((await controller.Register(request, CancellationToken.None)).Result);
        var duplicate = await controller.Register(new RegisterRequestDto
        {
            Name = "Another", Email = " SAME@example.test ", Password = "Password-456"
        }, CancellationToken.None);

        Assert.IsType<ConflictObjectResult>(duplicate.Result);
        Assert.Single(await db.Users.ToListAsync());
    }

    private static AppDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private sealed class TestTokenService : IJwtTokenService
    {
        public IssuedToken CreateToken(User user) =>
            new("test-access-token", DateTime.UtcNow.AddHours(1));
    }
}
